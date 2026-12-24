/*
 * 教材範例：看 idle thread 選哪個電源狀態，以及 device runtime PM 的計數。
 */
#include <zephyr/kernel.h>
#include <zephyr/device.h>
#include <zephyr/pm/pm.h>
#include <zephyr/pm/policy.h>
#include <zephyr/pm/device.h>
#include <zephyr/pm/device_runtime.h>

extern volatile uint32_t pm_entries;
extern volatile enum pm_state pm_last_state;

/* 一個假的感測器：callback 只印字，不碰任何硬體。 */
static int sensor_pm_action(const struct device *dev, enum pm_device_action action)
{
	ARG_UNUSED(dev);

	printk("  sensor: %s\n",
	       action == PM_DEVICE_ACTION_RESUME ? "resume" : "suspend");
	return 0;
}

PM_DEVICE_DEFINE(sensor, sensor_pm_action);
DEVICE_DEFINE(sensor, "sensor", NULL, PM_DEVICE_GET(sensor), NULL, NULL,
	      POST_KERNEL, CONFIG_KERNEL_INIT_PRIORITY_DEVICE, NULL);

static void nap(const char *tag, int32_t ms)
{
	uint32_t before = pm_entries;

	k_msleep(ms);

	printk("%s sleep %d ms -> %s\n", tag, ms,
	       pm_entries == before ? "k_cpu_idle" : pm_state_to_str(pm_last_state));
}

static void show(const char *what, int ret)
{
	const struct device *dev = DEVICE_GET(sensor);
	enum pm_device_state state;

	(void)pm_device_state_get(dev, &state);
	printk("%s ret=%d usage=%d state=%s\n", what, ret,
	       pm_device_runtime_usage(dev),
	       state == PM_DEVICE_STATE_SUSPENDING ? "suspending" : pm_device_state_str(state));
}

int main(void)
{
	const struct device *dev = DEVICE_GET(sensor);
	struct pm_policy_latency_request req;

	/* 第 1 部分：睡得越久，選到的狀態越深 */
	nap("A", 10);
	nap("B", 50);
	nap("C", 300);
	nap("D", 800);

	/* 第 2 部分：同樣睡 800 ms，但加上限制 */
	pm_policy_state_lock_get(PM_STATE_STANDBY, PM_ALL_SUBSTATES);
	nap("E lock", 800);
	pm_policy_state_lock_put(PM_STATE_STANDBY, PM_ALL_SUBSTATES);

	pm_policy_latency_request_add(&req, 5000);
	nap("F latency", 800);
	pm_policy_latency_request_remove(&req);

	/* 第 3 部分：device runtime PM 的使用計數 */
	show("enable    ", pm_device_runtime_enable(dev));
	show("get       ", pm_device_runtime_get(dev));
	show("get       ", pm_device_runtime_get(dev));
	show("put       ", pm_device_runtime_put(dev));
	show("put       ", pm_device_runtime_put(dev));
	show("put       ", pm_device_runtime_put(dev));

	show("get       ", pm_device_runtime_get(dev));
	show("put_async ", pm_device_runtime_put_async(dev, K_MSEC(100)));
	show("get       ", pm_device_runtime_get(dev));
	show("put_async ", pm_device_runtime_put_async(dev, K_MSEC(100)));
	k_msleep(200);
	show("after wait", 0);

	printk("done\n");
	k_sleep(K_FOREVER);
	return 0;
}
