use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

#[derive(Clone, Copy, Default, PartialEq)]
pub struct IslandRect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

pub struct WindowManager {
    pub rect: Mutex<IslandRect>,
    pub collapsed: AtomicBool,
}

impl WindowManager {
    pub fn new() -> Self {
        Self {
            rect: Mutex::new(IslandRect {
                x: 0.0,
                y: 0.0,
                w: 240.0,
                h: 6.0,
            }),
            collapsed: AtomicBool::new(true),
        }
    }

    pub fn set_rect(&self, rect: IslandRect, collapsed: bool) {
        *self.rect.lock().unwrap() = rect;
        self.collapsed.store(collapsed, Ordering::Relaxed);
    }
}

#[repr(C)]
struct AccentPolicy {
    accent_state: u32,
    accent_flags: u32,
    gradient_color: u32,
    animation_id: u32,
}

#[repr(C)]
struct WindowCompositionAttribData {
    attrib: u32,
    pv_data: *mut core::ffi::c_void,
    cb_data: usize,
}

#[cfg(target_os = "windows")]
extern "system" {
    fn SetWindowCompositionAttribute(
        hwnd: *mut core::ffi::c_void,
        data: *mut WindowCompositionAttribData,
    ) -> i32;
}

#[cfg(target_os = "windows")]
fn apply_acrylic_blur(window: &WebviewWindow) {
    let Ok(raw_hwnd) = window.hwnd() else {
        return;
    };
    let mut accent = AccentPolicy {
        accent_state: 4, // ACCENT_ENABLE_ACRYLICBLURBEHIND
        accent_flags: 2,
        // Minimal 1-alpha ABGR tint; CSS provides the visible light/dark glass gradient
        gradient_color: 0x01_00_00_00,
        animation_id: 0,
    };
    let mut data = WindowCompositionAttribData {
        attrib: 19, // WCA_ACCENT_POLICY
        pv_data: &mut accent as *mut _ as *mut core::ffi::c_void,
        cb_data: core::mem::size_of::<AccentPolicy>(),
    };
    unsafe {
        let _ = SetWindowCompositionAttribute(raw_hwnd.0 as *mut core::ffi::c_void, &mut data);
    }
}

#[cfg(target_os = "windows")]
fn apply_island_region(window: &WebviewWindow, rect: IslandRect, scale: f64) {
    use windows::Win32::Graphics::Gdi::{CreateRoundRectRgn, SetWindowRgn};

    let Ok(hwnd) = window.hwnd() else {
        return;
    };

    let r_logical = if rect.h < 12.0 {
        6.0
    } else if rect.h < 40.0 {
        18.0
    } else {
        24.0
    };

    let left = (rect.x * scale).round() as i32;
    let top = (rect.y * scale).round() as i32;
    let right = ((rect.x + rect.w) * scale).round() as i32 + 1;
    let bottom = ((rect.y + rect.h) * scale).round() as i32 + 1;
    let r = (r_logical * scale).round() as i32;

    unsafe {
        // Shift top up by r so top edge stays flat while bottom corners round cleanly
        let rgn = CreateRoundRectRgn(left, top - r, right, bottom, r * 2, r * 2);
        if !rgn.is_invalid() {
            let win_hwnd = windows::Win32::Foundation::HWND(hwnd.0);
            let _ = SetWindowRgn(win_hwnd, Some(rgn), true);
        }
    }
}

pub fn setup_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("island") {
        let mut init_scale = 1.0;
        let mut init_rect = IslandRect {
            x: 200.0,
            y: 0.0,
            w: 240.0,
            h: 6.0,
        };
        if let Ok(Some(monitor)) = window.primary_monitor() {
            let screen_size = monitor.size();
            let scale = monitor.scale_factor();
            init_scale = scale;
            let win_w = (640.0 * scale) as u32;
            let win_h = (360.0 * scale) as u32;
            let x = (screen_size.width as i32 - win_w as i32) / 2;

            let _ = window.set_size(PhysicalSize::new(win_w, win_h));
            let _ = window.set_position(PhysicalPosition::new(x, 0));
            init_rect.x = (640.0 - init_rect.w) / 2.0;
        }

        #[cfg(target_os = "windows")]
        {
            apply_acrylic_blur(&window);
            apply_island_region(&window, init_rect, init_scale);
        }

        // Spawn background cursor hit-test + dynamic acrylic region thread
        let handle = window.clone();
        std::thread::spawn(move || {
            run_cursor_poll(handle);
        });
    }
}

fn run_cursor_poll(window: WebviewWindow) {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

    let mut is_ignoring = false;
    let mut was_down = false;
    let mut last_region: (i32, i32, i32, i32) = (0, 0, 0, 0);

    loop {
        let mut pt = POINT::default();
        let cursor_ok = unsafe { GetCursorPos(&mut pt).is_ok() };

        let Ok(win_pos) = window.outer_position() else {
            std::thread::sleep(Duration::from_millis(60));
            continue;
        };

        let Some(state) = window.try_state::<WindowManager>() else {
            std::thread::sleep(Duration::from_millis(60));
            continue;
        };

        let rect = *state.rect.lock().unwrap();
        let scale = window.scale_factor().unwrap_or(1.0);

        // Keep native acrylic region synced to the animated island shape
        let q = (
            (rect.x * scale).round() as i32,
            (rect.y * scale).round() as i32,
            (rect.w * scale).round() as i32,
            (rect.h * scale).round() as i32,
        );
        if q != last_region {
            last_region = q;
            #[cfg(target_os = "windows")]
            apply_island_region(&window, rect, scale);
        }

        // Convert island rect in window to physical screen coords
        let island_screen_x = win_pos.x as f64 + (rect.x * scale);
        let island_screen_y = win_pos.y as f64 + (rect.y * scale);
        let island_screen_w = rect.w * scale;
        let island_screen_h = rect.h * scale;

        let margin = 14.0 * scale;
        let inside = cursor_ok
            && (pt.x as f64) >= (island_screen_x - margin)
            && (pt.x as f64) <= (island_screen_x + island_screen_w + margin)
            && (pt.y as f64) >= (island_screen_y - margin)
            && (pt.y as f64) <= (island_screen_y + island_screen_h + margin);

        // Check if user clicked left mouse button outside active panel
        let down = (unsafe { GetAsyncKeyState(0x01) } as u16 & 0x8000) != 0;
        if down && !was_down && !inside && !state.collapsed.load(Ordering::Relaxed) {
            let _ = window.emit("click-outside", ());
        }
        was_down = down;

        let should_ignore = !inside;

        if should_ignore != is_ignoring {
            is_ignoring = should_ignore;
            let _ = window.set_ignore_cursor_events(is_ignoring);
        }

        // Adaptive polling: 16ms when cursor is near/inside or panel is open, 60ms when idle/distant
        let is_collapsed = state.collapsed.load(Ordering::Relaxed);
        let is_near = cursor_ok && (pt.y as f64) < (island_screen_y + island_screen_h + 60.0 * scale);
        if is_collapsed && !inside && !is_near {
            std::thread::sleep(Duration::from_millis(60));
        } else {
            std::thread::sleep(Duration::from_millis(16));
        }
    }
}
