# build: build-sync
# sys_heap_init 寫了哪些位元組：先把整塊 heap 填 0xAA，返回後列出不再是 0xAA 的位元組
break sys_heap_init
continue
printf "ch1-5 sys_heap_init mem=0x%x bytes=%u\n", $r1, $r2
shell LC_ALL=C awk 'BEGIN{for(i=0;i<58856;i++)printf "\252"}' > /tmp/ch01-heap.aa
restore /tmp/ch01-heap.aa binary 0x20001a18
finish
dump binary memory /tmp/ch01-heap.out 0x20001a18 0x20010000
shell cmp -l /tmp/ch01-heap.aa /tmp/ch01-heap.out | awk '{o=$1-1; if(n && o!=p+1) printf "\n"; if(!n || o!=p+1) printf "ch1-5 +%d:", o; v=int($3/100)*64+int($3/10)%10*8+$3%10; printf " %02x", v; p=o; n++} END{print "\nch1-5 written bytes=" n}'
shell /bin/rm -f /tmp/ch01-heap.aa /tmp/ch01-heap.out
