#include "soc/soc.h"
#include "soc/rtc_cntl_reg.h"
#include "esp_rom_sys.h"

void bootloader_hooks_include(void) {}

// Only enabled for this verified 3.3 V retail CoreS3 target. GC0308 PCLK drives
// GPIO45, a VDD_SPI strapping pin, when a warm reset samples the boot pins.
// Restore the normal cold-boot voltage before reading the application image.
// These are volatile RTC bits. No eFuse or permanent security setting changes.
void bootloader_before_init(void) {
    REG_SET_BIT(RTC_CNTL_SDIO_CONF_REG,
                RTC_CNTL_XPD_SDIO_REG | RTC_CNTL_SDIO_TIEH | RTC_CNTL_SDIO_FORCE);
    esp_rom_delay_us(1000);
}
