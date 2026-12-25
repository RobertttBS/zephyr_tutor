# build: build
# 圖解總覽第 3 段：PendSV 存好 main 之後，把 r4、r6、r7、r12 當暫存用
break z_arm_pendsv
continue
printf "ch4 pendsv in: r4=0x%x r5=0x%x r6=0x%x r7=0x%x r9=0x%x\n", $r4, $r5, $r6, $r7, $r9
break *0x828
continue
printf "ch4 set current: r4=0x%x r5=0x%x r6=0x%x r7=0x%x r9=0x%x r12=0x%x\n", $r4, $r5, $r6, $r7, $r9, $r12
break *0x832
continue
printf "ch4 tls done: r4=0x%x r5=0x%x r6=0x%x r7=0x%x r9=0x%x\n", $r4, $r5, $r6, $r7, $r9
