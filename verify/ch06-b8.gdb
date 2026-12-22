# build: build-isr
break isr1
continue
printf "ch6-5 isr1 ipsr=%u lr=0x%x\n", $xpsr & 0x1ff, $lr
break isr4
continue
printf "ch6-4 isr4 ipsr=%u arg=0x%x\n", $xpsr & 0x1ff, $r0
printf "ch6-3 swt[39]={0x%x, 0x%x}\n", _sw_isr_table[39].arg, _sw_isr_table[39].isr
