CREATE OR REPLACE FUNCTION finance_notify_change() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rec jsonb;
  aid uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    rec := to_jsonb(OLD);
  ELSE
    rec := to_jsonb(NEW);
  END IF;

  IF TG_TABLE_NAME = 'accounts' THEN
    aid := NULLIF(rec->>'id', '')::uuid;
  ELSIF TG_TABLE_NAME = 'tasks' THEN
    SELECT p.account_id INTO aid FROM projects p WHERE p.id = NULLIF(rec->>'project_id', '')::uuid;
  ELSE
    aid := NULLIF(rec->>'account_id', '')::uuid;
  END IF;

  IF aid IS NOT NULL THEN
    PERFORM pg_notify(
      'finance_changes',
      json_build_object('accountId', aid::text, 'table', TG_TABLE_NAME, 'op', TG_OP)::text
    );
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'accounts',
    'account_members',
    'account_invites',
    'transactions',
    'transaction_attachments',
    'categories',
    'budgets',
    'spending_limits',
    'sales_targets',
    'financial_goals',
    'monthly_closings',
    'tags',
    'suppliers',
    'doc_templates',
    'generated_documents',
    'leads',
    'lead_options',
    'service_types',
    'projects',
    'tasks',
    'project_kanban_settings',
    'financial_services',
    'partners',
    'commissions'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS finance_realtime_change ON %I', tbl);
    EXECUTE format(
      'CREATE TRIGGER finance_realtime_change AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION finance_notify_change()',
      tbl
    );
  END LOOP;
END;
$$;
