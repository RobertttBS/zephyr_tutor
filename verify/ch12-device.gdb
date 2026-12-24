# build: build-pm-app
# qemu: -icount shift=6
# 第 5 回：device runtime PM 的使用計數
tbreak pm_device_runtime_enable if $r0 == (unsigned)&__device_sensor
continue
printf "ch12 boot: usage=%u state=%d flags=%#x\n", __pm_device_sensor.base.usage, __pm_device_sensor.base.state, (int)__pm_device_sensor.base.flags
finish
printf "ch12 enable: usage=%u state=%d flags=%#x\n", __pm_device_sensor.base.usage, __pm_device_sensor.base.state, (int)__pm_device_sensor.base.flags
break pm_device_runtime_get if $r0 == (unsigned)&__device_sensor
continue
finish
printf "ch12 get#1: usage=%u state=%d sem=%u\n", __pm_device_sensor.base.usage, __pm_device_sensor.base.state, __pm_device_sensor.lock.count
continue
finish
printf "ch12 get#2: usage=%u state=%d\n", __pm_device_sensor.base.usage, __pm_device_sensor.base.state
delete
break pm_device_runtime_put if $r0 == (unsigned)&__device_sensor
continue
finish
printf "ch12 put#1: usage=%u state=%d\n", __pm_device_sensor.base.usage, __pm_device_sensor.base.state
continue
finish
printf "ch12 put#2: usage=%u state=%d\n", __pm_device_sensor.base.usage, __pm_device_sensor.base.state
continue
finish
printf "ch12 put#3: usage=%u state=%d\n", __pm_device_sensor.base.usage, __pm_device_sensor.base.state
