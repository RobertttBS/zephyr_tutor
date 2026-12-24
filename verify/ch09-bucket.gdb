# build: build-heap-app
# 第 4、5 回：alloc_chunk 走哪一條路
break lab_fragment
continue
break alloc_chunk
continue
printf "ch9 first alloc: sz=%u avail=0x%x\n", sz, h->avail_buckets
delete
break lab_step if $r0 == 4
continue
break alloc_chunk
continue
printf "ch9 alloc60: sz=%u avail=0x%x b3.next=%u\n", sz, h->avail_buckets, h->buckets[3].next
finish
printf "ch9 alloc60 returns chunk %u\n", $r0
delete
break lab_step if $r0 == 6
continue
break alloc_chunk
continue
printf "ch9 retry60: sz=%u avail=0x%x b3.next=%u b4.next=%u\n", sz, h->avail_buckets, h->buckets[3].next, h->buckets[4].next
finish
printf "ch9 retry60 returns chunk %u\n", $r0
