use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::{Duration, Instant};

use innertube_rs::endpoints::player::resolve_stream_url_full;
use innertube_rs::models::format::StreamingFormat;
use innertube_rs::models::music::{MusicSearchFilter, MusicTrackItem};
use innertube_rs::Innertube;
use serde::{Deserialize, Serialize};
use tokio::sync::{Mutex, Notify, OnceCell, RwLock};

const CACHE_TTL: Duration = Duration::from_secs(30 * 60);
const CACHE_MAX_ENTRIES: usize = 64;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrackMetadata {
    pub id: String,
    pub title: String,
    pub uploader: String,
    pub duration_secs: Option<u64>,
    pub thumbnail_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StreamPayload {
    pub stream_url: String,
    pub title: String,
    pub artist: String,
    pub thumbnail_url: Option<String>,
    pub duration_secs: Option<u64>,
}

#[derive(Debug, Clone)]
pub struct CachedStream {
    pub url: String,
    pub content_type: String,
    pub content_length: Option<u64>,
    pub expires_at: Instant,
    inserted_at: Instant,
}

#[derive(Clone)]
pub struct MusicEngine {
    client: Arc<OnceCell<Innertube>>,
    cache: Arc<RwLock<HashMap<String, CachedStream>>>,
    in_flight: Arc<Mutex<HashMap<String, Arc<Notify>>>>,
}

impl Default for MusicEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl MusicEngine {
    pub fn new() -> Self {
        Self {
            client: Arc::new(OnceCell::new()),
            cache: Arc::new(RwLock::new(HashMap::new())),
            in_flight: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub fn warmup(&self) {
        let engine = self.clone();
        tauri::async_runtime::spawn(async move {
            if let Err(err) = engine.get_client().await {
                #[cfg(debug_assertions)]
                eprintln!("[innertube] warmup failed: {err}");
                let _ = err;
            }
        });
    }

    async fn get_client(&self) -> Result<&Innertube, String> {
        self.client
            .get_or_try_init(|| async {
                // innertube-rs + QuickJS player decipher init can exceed Windows default debug stack
                let (tx, rx) = tokio::sync::oneshot::channel();
                std::thread::Builder::new()
                    .name("innertube-init".into())
                    .stack_size(8 * 1024 * 1024)
                    .spawn(move || {
                        let res = match tokio::runtime::Builder::new_current_thread()
                            .enable_all()
                            .build()
                        {
                            Ok(rt) => rt.block_on(async {
                                Innertube::new()
                                    .await
                                    .map_err(|e| format!("Failed to initialize InnerTube client: {e}"))
                            }),
                            Err(e) => Err(format!("Failed to create init runtime: {e}")),
                        };
                        let _ = tx.send(res);
                    })
                    .map_err(|e| format!("Failed to spawn init thread: {e}"))?;

                rx.await
                    .map_err(|_| "InnerTube init thread terminated unexpectedly".to_string())?
            })
            .await
    }

    pub fn validate_video_id(id: &str) -> Result<(), String> {
        if id.is_empty() {
            return Err("video_id cannot be empty".to_string());
        }
        if id.len() > 32 {
            return Err("video_id exceeds maximum length".to_string());
        }
        if !id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
        {
            return Err("Invalid video_id format".to_string());
        }
        Ok(())
    }

    fn track_from_music_item(item: MusicTrackItem) -> Option<TrackMetadata> {
        let id = item.video_id.trim().to_string();
        if id.is_empty() {
            return None;
        }
        let duration_secs = item
            .duration_ms
            .map(|ms| ms / 1000)
            .or_else(|| item.duration.as_deref().and_then(parse_duration_str));
        if duration_secs.unwrap_or(0) == 0 {
            return None;
        }
        let uploader = if item.artists.is_empty() {
            "Unknown".to_string()
        } else {
            item.artists
                .iter()
                .map(|a| a.name.trim())
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join(", ")
        };
        let uploader = if uploader.is_empty() {
            "Unknown".to_string()
        } else {
            uploader
        };
        Some(TrackMetadata {
            id,
            title: item.title,
            uploader,
            duration_secs,
            thumbnail_url: item.thumbnail,
        })
    }

    pub async fn search_songs(&self, query: &str) -> Result<Vec<TrackMetadata>, String> {
        let q = query.trim();
        if q.is_empty() {
            return Ok(Vec::new());
        }

        let yt = self.get_client().await?;
        let results = yt
            .music()
            .search(q, Some(MusicSearchFilter::Songs))
            .await
            .map_err(|e| format!("Search failed: {e}"))?;

        let mut tracks = Vec::new();
        let mut seen = HashSet::new();

        for item in results.songs.into_iter().chain(results.videos.into_iter()) {
            if let Some(track) = Self::track_from_music_item(item) {
                if seen.insert(track.id.clone()) {
                    tracks.push(track);
                    if tracks.len() >= 10 {
                        break;
                    }
                }
            }
        }

        Ok(tracks)
    }

    pub async fn get_up_next(&self, video_id: &str) -> Result<Vec<TrackMetadata>, String> {
        let vid = video_id.trim();
        Self::validate_video_id(vid)?;

        let yt = self.get_client().await?;
        let page = yt
            .music()
            .get_radio_page(vid, None)
            .await
            .map_err(|e| format!("Failed to fetch up next: {e}"))?;

        let mut tracks = Vec::new();
        let mut seen = HashSet::new();
        seen.insert(vid.to_string());

        for item in page.tracks {
            if let Some(track) = Self::track_from_music_item(item) {
                if seen.insert(track.id.clone()) {
                    tracks.push(track);
                    if tracks.len() >= 15 {
                        break;
                    }
                }
            }
        }

        Ok(tracks)
    }

    async fn get_cached(&self, video_id: &str) -> Option<CachedStream> {
        let guard = self.cache.read().await;
        let entry = guard.get(video_id)?;
        if Instant::now() < entry.expires_at {
            Some(entry.clone())
        } else {
            None
        }
    }

    async fn put_cached(&self, video_id: String, entry: CachedStream) {
        let mut guard = self.cache.write().await;
        if guard.len() >= CACHE_MAX_ENTRIES && !guard.contains_key(&video_id) {
            if let Some(oldest_key) = guard
                .iter()
                .min_by_key(|(_, v)| v.inserted_at)
                .map(|(k, _)| k.clone())
            {
                guard.remove(&oldest_key);
            }
        }
        guard.insert(video_id, entry);
    }

    pub async fn invalidate_cached(&self, video_id: &str) {
        let mut guard = self.cache.write().await;
        guard.remove(video_id);
    }

    pub async fn resolve_stream(
        &self,
        video_id: &str,
        force_refresh: bool,
    ) -> Result<CachedStream, String> {
        let vid = video_id.trim();
        Self::validate_video_id(vid)?;

        if !force_refresh {
            if let Some(cached) = self.get_cached(vid).await {
                return Ok(cached);
            }
        } else {
            self.invalidate_cached(vid).await;
        }

        // Deduplicate concurrent resolves for the same video_id
        let notify = {
            let mut flight = self.in_flight.lock().await;
            if let Some(existing) = flight.get(vid).cloned() {
                drop(flight);
                existing.notified().await;
                if let Some(cached) = self.get_cached(vid).await {
                    return Ok(cached);
                }
                // Previous attempt failed or was invalidated; fall through to retry once
                let mut flight = self.in_flight.lock().await;
                let n = Arc::new(Notify::new());
                flight.insert(vid.to_string(), n.clone());
                n
            } else {
                let n = Arc::new(Notify::new());
                flight.insert(vid.to_string(), n.clone());
                n
            }
        };

        let result = self.fetch_and_select_audio(vid).await;

        if let Ok(ref stream) = result {
            self.put_cached(vid.to_string(), stream.clone()).await;
        }

        {
            let mut flight = self.in_flight.lock().await;
            flight.remove(vid);
        }
        notify.notify_waiters();

        result
    }

    async fn fetch_and_select_audio(&self, video_id: &str) -> Result<CachedStream, String> {
        let yt = self.get_client().await?;
        let player_res = yt
            .get_video_info(video_id)
            .await
            .map_err(|e| format!("Failed to fetch player info: {e}"))?;

        let streaming = player_res
            .streaming_data
            .as_ref()
            .ok_or_else(|| "No streaming data returned by InnerTube".to_string())?;

        let candidates: Vec<&StreamingFormat> = streaming
            .adaptive_formats
            .iter()
            .chain(streaming.formats.iter())
            .filter(|f| f.is_audio_only())
            .filter(|f| f.url.is_some() || f.signature_cipher.is_some() || f.cipher.is_some())
            .collect();

        let selected = select_best_audio_format(&candidates)
            .ok_or_else(|| "No audio-only format found for track".to_string())?;

        let url = resolve_stream_url_full(
            selected,
            &yt.player.decipherer,
            yt.session.po_token.as_deref(),
            None,
        )
        .map_err(|e| format!("Failed to decipher stream URL: {e}"))?;

        if url.ends_with(".m3u8") || url.contains("/hls_playlist/") {
            return Err("Live streams and HLS broadcasts are not supported".to_string());
        }

        let content_type = selected
            .mime_type
            .split(';')
            .next()
            .map(|s| s.trim().to_string())
            .filter(|s| s.starts_with("audio/"))
            .unwrap_or_else(|| "audio/mp4".to_string());

        let content_length = selected
            .content_length
            .as_deref()
            .and_then(|s| s.parse::<u64>().ok());

        let now = Instant::now();
        Ok(CachedStream {
            url,
            content_type,
            content_length,
            expires_at: now + CACHE_TTL,
            inserted_at: now,
        })
    }

    pub fn prefetch_stream(&self, video_id: String) {
        let engine = self.clone();
        tauri::async_runtime::spawn(async move {
            if let Err(err) = engine.resolve_stream(&video_id, false).await {
                #[cfg(debug_assertions)]
                eprintln!("[innertube] prefetch failed for {video_id}: {err}");
                let _ = err;
            }
        });
    }
}

fn select_best_audio_format<'a>(candidates: &[&'a StreamingFormat]) -> Option<&'a StreamingFormat> {
    let best_webm = candidates
        .iter()
        .copied()
        .filter(|f| f.mime_type.starts_with("audio/webm"))
        .max_by_key(|f| f.bitrate);
    if best_webm.is_some() {
        return best_webm;
    }

    let best_mp4 = candidates
        .iter()
        .copied()
        .filter(|f| f.mime_type.starts_with("audio/mp4"))
        .max_by_key(|f| f.bitrate);
    if best_mp4.is_some() {
        return best_mp4;
    }

    candidates.iter().copied().max_by_key(|f| f.bitrate)
}

fn parse_duration_str(s: &str) -> Option<u64> {
    let parts: Vec<&str> = s.trim().split(':').collect();
    match parts.as_slice() {
        [m, sec] => {
            let mins = m.parse::<u64>().ok()?;
            let secs = sec.parse::<u64>().ok()?;
            Some(mins * 60 + secs)
        }
        [h, m, sec] => {
            let hrs = h.parse::<u64>().ok()?;
            let mins = m.parse::<u64>().ok()?;
            let secs = sec.parse::<u64>().ok()?;
            Some(hrs * 3600 + mins * 60 + secs)
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_validate_video_id() {
        assert!(MusicEngine::validate_video_id("dQw4w9WgXcQ").is_ok());
        assert!(MusicEngine::validate_video_id("abc-123_XYZ").is_ok());
        assert!(MusicEngine::validate_video_id("").is_err());
        assert!(MusicEngine::validate_video_id("bad id").is_err());
        assert!(MusicEngine::validate_video_id("bad/id").is_err());
        assert!(MusicEngine::validate_video_id(&"a".repeat(33)).is_err());
    }

    #[test]
    fn test_parse_duration_str() {
        assert_eq!(parse_duration_str("3:45"), Some(225));
        assert_eq!(parse_duration_str("1:02:03"), Some(3723));
        assert_eq!(parse_duration_str("invalid"), None);
    }

    #[test]
    fn test_select_best_audio_prefers_webm_then_mp4() {
        let mp4_high = StreamingFormat {
            itag: 140,
            mime_type: "audio/mp4; codecs=\"mp4a.40.2\"".to_string(),
            bitrate: 192_000,
            url: Some("https://example.com/140".to_string()),
            ..Default::default()
        };
        let webm_mid = StreamingFormat {
            itag: 251,
            mime_type: "audio/webm; codecs=\"opus\"".to_string(),
            bitrate: 128_000,
            url: Some("https://example.com/251".to_string()),
            ..Default::default()
        };
        let candidates = vec![&mp4_high, &webm_mid];
        assert_eq!(select_best_audio_format(&candidates).unwrap().itag, 251);

        let mp4_only = vec![&mp4_high];
        assert_eq!(select_best_audio_format(&mp4_only).unwrap().itag, 140);
    }
}
