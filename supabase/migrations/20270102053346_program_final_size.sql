-- #3346: a final of more than 80 entrants (a marathon) had the whole program PDF refused.
-- admin_import_program takes up to 200 entrants in a final; the app says so in the preview
-- (MAX_FINAL_ENTRANTS, src/domain/program-plan.ts). The rest is the definition in force.
do $$
declare
  v_old constant text := 'jsonb_array_length(ev -> ''entries'') > 80';
  v_def text := pg_get_functiondef('admin_import_program(text,jsonb,jsonb)'::regprocedure);
begin
  if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'passage not found once: %', v_old;
  end if;
  execute replace(v_def, v_old, 'jsonb_array_length(ev -> ''entries'') > 200');
end $$;
