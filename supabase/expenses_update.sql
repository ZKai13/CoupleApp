-- 改账:自己记的账可以修改(金额、名字、分类、怎么分、日期)
-- 到 Supabase 的 SQL Editor 里整段运行一次

-- using:能改"哪些行"(只有自己付的);with check:改完之后"这一行"还必须是自己的,
-- 防止把账改成别人付的
create policy "只能修改自己记的账" on public.expenses
  for update to authenticated
  using (paid_by = auth.uid())
  with check (paid_by = auth.uid());
