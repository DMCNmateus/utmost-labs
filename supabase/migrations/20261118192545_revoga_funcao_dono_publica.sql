-- A cópia antiga em public não é mais usada pelas políticas:
-- ninguém pela API pode chamá-la.
revoke execute on function public.is_owner() from public, anon, authenticated;
