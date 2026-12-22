-- Second copy of the account's private key (ADR 0064), encrypted by a key derived from the
-- note key, so a password reset with the recovery key keeps the shared spaces.
ALTER TABLE accounts ADD COLUMN recovery_private_key TEXT;
