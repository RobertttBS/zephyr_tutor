# 印出 timeout_list：每個節點的名字和 dticks
define dl
  set $p = timeout_list.head
  printf "ch11   list:"
  while $p != &timeout_list
    set $t = (struct _timeout *)$p
    if $t == &tm_a.timeout
      printf " A"
    end
    if $t == &tm_b.timeout
      printf " B"
    end
    if $t == &tm_c.timeout
      printf " C"
    end
    if $t == &z_main_thread.base.timeout
      printf " main"
    end
    printf "=%d", (int)$t->dticks
    set $p = $p->next
  end
  printf "  curr_tick=%d\n", (int)curr_tick
end
