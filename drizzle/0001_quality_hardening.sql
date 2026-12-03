CREATE UNIQUE INDEX "account_members_account_user_idx" ON "account_members" USING btree ("account_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_personal_owner_idx" ON "accounts" USING btree ("owner_id") WHERE "accounts"."type" = 'PERSONAL';--> statement-breakpoint
CREATE UNIQUE INDEX "commissions_transaction_ref_idx" ON "commissions" USING btree ("transaction_ref");