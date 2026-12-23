use axum::body::Body;
use axum::extract::{Path, State};
use axum::http::{header, HeaderMap, HeaderValue, Response, StatusCode};
use axum::routing::get;
use axum::Router;
use tokio::net::TcpListener;

use crate::innertube::MusicEngine;

const PROXY_USER_AGENT: &str =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

#[derive(Clone, Debug)]
pub struct ProxyState {
    pub port: u16,
}

#[derive(Clone)]
struct ProxyContext {
    engine: MusicEngine,
    http: reqwest::Client,
}

pub async fn start_proxy(engine: MusicEngine) -> Result<ProxyState, String> {
    let http = reqwest::Client::builder()
        .user_agent(PROXY_USER_AGENT)
        .build()
        .map_err(|e| format!("Failed to build proxy HTTP client: {e}"))?;

    let ctx = ProxyContext { engine, http };

    let app = Router::new()
        .route("/stream/{video_id}", get(handle_stream).options(handle_options))
        .with_state(ctx);

    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("Failed to bind local audio proxy: {e}"))?;

    let port = listener
        .local_addr()
        .map_err(|e| format!("Failed to read proxy address: {e}"))?
        .port();

    tauri::async_runtime::spawn(async move {
        if let Err(err) = axum::serve(listener, app).await {
            eprintln!("[proxy] server exited with error: {err}");
        }
    });

    Ok(ProxyState { port })
}

fn apply_cors_headers(headers: &mut HeaderMap) {
    headers.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, HeaderValue::from_static("*"));
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_HEADERS,
        HeaderValue::from_static("Range"),
    );
    headers.insert(
        header::ACCESS_CONTROL_EXPOSE_HEADERS,
        HeaderValue::from_static("Content-Length, Content-Range, Accept-Ranges"),
    );
    headers.insert(header::ACCEPT_RANGES, HeaderValue::from_static("bytes"));
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
}

async fn handle_options() -> Response<Body> {
    let mut headers = HeaderMap::new();
    apply_cors_headers(&mut headers);
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_METHODS,
        HeaderValue::from_static("GET, OPTIONS"),
    );
    let mut resp = Response::new(Body::empty());
    *resp.status_mut() = StatusCode::NO_CONTENT;
    *resp.headers_mut() = headers;
    resp
}

async fn fetch_upstream(
    http: &reqwest::Client,
    url: &str,
    range_header: Option<&HeaderValue>,
) -> Result<reqwest::Response, reqwest::Error> {
    let mut req = http.get(url).header(header::USER_AGENT, PROXY_USER_AGENT);
    if let Some(range) = range_header {
        if let Ok(val) = range.to_str() {
            req = req.header(header::RANGE, val);
        }
    }
    req.send().await
}

async fn handle_stream(
    Path(video_id): Path<String>,
    State(ctx): State<ProxyContext>,
    req_headers: HeaderMap,
) -> Response<Body> {
    if MusicEngine::validate_video_id(&video_id).is_err() {
        return error_response(StatusCode::BAD_REQUEST, "Invalid video_id");
    }

    let range_header = req_headers.get(header::RANGE);

    let stream_info = match ctx.engine.resolve_stream(&video_id, false).await {
        Ok(s) => s,
        Err(err) => {
            return error_response(StatusCode::BAD_GATEWAY, &format!("Resolve failed: {err}"));
        }
    };

    let mut upstream = match fetch_upstream(&ctx.http, &stream_info.url, range_header).await {
        Ok(r) => r,
        Err(err) => {
            return error_response(StatusCode::BAD_GATEWAY, &format!("Upstream error: {err}"));
        }
    };

    // 403 Auto-Recovery: invalidate cache, force refresh once, and retry
    if upstream.status() == reqwest::StatusCode::FORBIDDEN {
        let refreshed = match ctx.engine.resolve_stream(&video_id, true).await {
            Ok(s) => s,
            Err(err) => {
                return error_response(
                    StatusCode::BAD_GATEWAY,
                    &format!("Refresh resolve failed: {err}"),
                );
            }
        };
        upstream = match fetch_upstream(&ctx.http, &refreshed.url, range_header).await {
            Ok(r) => r,
            Err(err) => {
                return error_response(
                    StatusCode::BAD_GATEWAY,
                    &format!("Retry upstream error: {err}"),
                );
            }
        };
    }

    let status = StatusCode::from_u16(upstream.status().as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
    let mut headers = HeaderMap::new();
    apply_cors_headers(&mut headers);

    if let Some(ct) = upstream.headers().get(reqwest::header::CONTENT_TYPE) {
        headers.insert(header::CONTENT_TYPE, ct.clone());
    } else if let Ok(hv) = HeaderValue::from_str(&stream_info.content_type) {
        headers.insert(header::CONTENT_TYPE, hv);
    }

    if let Some(cl) = upstream.headers().get(reqwest::header::CONTENT_LENGTH) {
        headers.insert(header::CONTENT_LENGTH, cl.clone());
    } else if let Some(len) = stream_info.content_length {
        if let Ok(hv) = HeaderValue::from_str(&len.to_string()) {
            headers.insert(header::CONTENT_LENGTH, hv);
        }
    }

    if let Some(cr) = upstream.headers().get(reqwest::header::CONTENT_RANGE) {
        headers.insert(header::CONTENT_RANGE, cr.clone());
    }

    let body = Body::from_stream(upstream.bytes_stream());
    let mut response = Response::new(body);
    *response.status_mut() = status;
    *response.headers_mut() = headers;
    response
}

fn error_response(status: StatusCode, msg: &str) -> Response<Body> {
    let mut headers = HeaderMap::new();
    apply_cors_headers(&mut headers);
    let mut resp = Response::new(Body::from(msg.to_string()));
    *resp.status_mut() = status;
    *resp.headers_mut() = headers;
    resp
}
