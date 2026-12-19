#![no_std]

use core::{panic::PanicInfo, ptr, slice};

const WIDTH: usize = 10;
const CAPACITY: usize = 4096;
static mut DATES: [u8; WIDTH * CAPACITY] = [0; WIDTH * CAPACITY];

#[panic_handler]
fn panic(_: &PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

#[unsafe(no_mangle)]
pub extern "C" fn dates_buffer() -> *mut u8 {
    ptr::addr_of_mut!(DATES).cast()
}

#[unsafe(no_mangle)]
pub extern "C" fn format_dates(count: usize) {
    if count > CAPACITY {
        return;
    }

    // Node writes the buffer before calling and reads it after this synchronous call.
    let dates = unsafe { slice::from_raw_parts_mut(dates_buffer(), count * WIDTH) };
    for date in dates.chunks_exact_mut(WIDTH) {
        let [y0, y1, y2, y3, dash1, m0, m1, dash2, d0, d1] = *date else {
            unreachable!()
        };
        if dash1 == b'-'
            && dash2 == b'-'
            && [y0, y1, y2, y3, m0, m1, d0, d1]
                .iter()
                .all(u8::is_ascii_digit)
        {
            date.copy_from_slice(&[d0, d1, b'/', m0, m1, b'/', y0, y1, y2, y3]);
        } else {
            date[0] = 0; // Let JavaScript handle null dates and legacy formats.
        }
    }
}
