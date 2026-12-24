/*
 * Ch13 範例：自己寫一個「假的 UART」，讓同一個 uart_poll_out() 走到兩個不同的 driver。
 * ram_uart 不碰任何硬體，只把字元存進 RAM 裡的陣列。
 */
#include <errno.h>
#include <zephyr/kernel.h>
#include <zephyr/device.h>
#include <zephyr/drivers/uart.h>

struct ram_uart_config {
	char *buf;
	size_t size;
};

struct ram_uart_data {
	size_t len;
};

static void ram_uart_poll_out(const struct device *dev, unsigned char c)
{
	const struct ram_uart_config *config = dev->config;
	struct ram_uart_data *data = dev->data;

	if (data->len < config->size - 1) {
		config->buf[data->len++] = c;
	}
}

static int ram_uart_poll_in(const struct device *dev, unsigned char *c)
{
	return -1;
}

static DEVICE_API(uart, ram_uart_api) = {
	.poll_in = ram_uart_poll_in,
	.poll_out = ram_uart_poll_out,
};

static int ram_uart_init(const struct device *dev)
{
	return 0;
}

/* 故意讓初始化失敗 */
static int broken_uart_init(const struct device *dev)
{
	return -EIO;
}

static char ram_buf[16];
static const struct ram_uart_config ram_config = { .buf = ram_buf, .size = sizeof(ram_buf) };
static struct ram_uart_data ram_data;

static char broken_buf[16];
static const struct ram_uart_config broken_config = { .buf = broken_buf,
						      .size = sizeof(broken_buf) };
static struct ram_uart_data broken_data;

DEVICE_DEFINE(ram_uart, "ram_uart", ram_uart_init, NULL, &ram_data, &ram_config,
	      POST_KERNEL, 50, &ram_uart_api);
DEVICE_DEFINE(broken_uart, "broken_uart", broken_uart_init, NULL, &broken_data, &broken_config,
	      POST_KERNEL, 51, &ram_uart_api);

/* 只認得 struct device 和 UART API，不知道對面是哪一種 driver */
static void say(const struct device *dev, const char *s)
{
	while (*s != '\0') {
		uart_poll_out(dev, *s++);
	}
}

int main(void)
{
	const struct device *con = DEVICE_DT_GET(DT_CHOSEN(zephyr_console));
	const struct device *ram = DEVICE_GET(ram_uart);
	const struct device *broken = DEVICE_GET(broken_uart);

	say(con, "say: hello\r\n");
	say(ram, "hello");
	printk("ram: buf=%s len=%u\n", ram_buf, (unsigned int)ram_data.len);

	printk("ready: con=%d ram=%d broken=%d\n", device_is_ready(con), device_is_ready(ram),
	       device_is_ready(broken));
	printk("broken: init_res=%u binding=%d\n", broken->state->init_res,
	       device_get_binding("broken_uart") != NULL);

	say(broken, "!");
	printk("broken: len=%u\n", (unsigned int)broken_data.len);

	printk("err_check: ram=%d\n", uart_err_check(ram));
	return 0;
}
