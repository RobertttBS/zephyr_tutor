# build: build-heap-app
# 第 1、3、4、5 回：每一步之後走訪所有 chunk
define dump
  set $h = lab_sys_heap.heap
  printf "ch9 step %d: end=%u avail=0x%x free=%u alloc=%u |", $arg0, $h->end_chunk, $h->avail_buckets, $h->free_bytes, $h->allocated_bytes
  set $c = 0
  while $c < $h->end_chunk
    set $f = (unsigned short *)((char *)$h + 8 * $c)
    printf " [c%u size=%u used=%u left=%u", $c, $f[1] >> 1, $f[1] & 1, $f[0]
    if ($f[1] & 1) == 0
      printf " prev=%u next=%u", $f[2], $f[3]
    end
    printf "]"
    set $c = $c + ($f[1] >> 1)
  end
  printf " | buckets=%u,%u,%u,%u,%u\n", $h->buckets[0].next, $h->buckets[1].next, $h->buckets[2].next, $h->buckets[3].next, $h->buckets[4].next
end
break lab_step
continue
printf "ch9 layout: heap_mem=%p h=%p sizeof(z_heap)=%u sys_heap.heap-mem=%u\n", &heap_mem, lab_sys_heap.heap, sizeof(struct z_heap), (char *)lab_sys_heap.heap - (char *)&heap_mem
dump 0
continue
dump 1
printf "ch9 ptr: a=%p offset=%u\n", pa, (char *)pa - (char *)&heap_mem
printf "ch9 header of a: left=%u size_and_used=0x%x end marker: size_and_used=0x%x left=%u\n", *(unsigned short *)((char *)pa - 4), *(unsigned short *)((char *)pa - 2), *(unsigned short *)((char *)&heap_mem + 250), *(unsigned short *)((char *)&heap_mem + 248)
continue
dump 2
continue
dump 3
continue
dump 4
continue
dump 5
printf "ch9 alloc60: %p\n", pe
continue
dump 6
continue
dump 7
printf "ch9 alloc60 after merge: offset=%u\n", (char *)pe - (char *)&heap_mem
