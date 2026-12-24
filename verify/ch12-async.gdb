# build: build-pm-app
# qemu: -icount shift=6
# 第 6 回：put_async 只排工作；工作還沒跑就 get 會取消它
tbreak pm_device_runtime_put_async if $r0 == (unsigned)&__device_sensor
continue
finish
printf "ch12 put_async#1: usage=%u state=%d\n", __pm_device_sensor.base.usage, __pm_device_sensor.base.state
break sensor_pm_action
tbreak pm_device_runtime_get if $r0 == (unsigned)&__device_sensor
continue
finish
printf "ch12 get: usage=%u state=%d (sensor_pm_action not called)\n", __pm_device_sensor.base.usage, __pm_device_sensor.base.state
tbreak pm_device_runtime_put_async if $r0 == (unsigned)&__device_sensor
continue
finish
printf "ch12 put_async#2: usage=%u state=%d\n", __pm_device_sensor.base.usage, __pm_device_sensor.base.state
tbreak *pm_system_suspend
continue
printf "ch12 main sleeps 200 ms: idle ticks=%d\n", (int)$r0
continue
printf "ch12 work runs: action=%d in_sysworkq=%d state=%d\n", action, _kernel.cpus[0].current == &k_sys_work_q.thread, __pm_device_sensor.base.state
tbreak pm_state_set
continue
printf "ch12 after work: state=%d events=%#x\n", __pm_device_sensor.base.state, __pm_device_sensor.event.events
