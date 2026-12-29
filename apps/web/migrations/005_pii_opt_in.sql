alter table policies alter column pii_redaction set default false;
update policies set pii_redaction = false where id = 1;
