-- Additive only: preserve the historical follow-up and all existing contact data.
-- Empty means unverified, not "no". No inference from missing dates.
ALTER TABLE recruitment_contacts ADD COLUMN first_email TEXT NOT NULL DEFAULT '' CHECK(first_email IN ('','yes','no'));
ALTER TABLE recruitment_contacts ADD COLUMN first_call TEXT NOT NULL DEFAULT '' CHECK(first_call IN ('','yes','no'));
ALTER TABLE recruitment_contacts ADD COLUMN recall_requested TEXT NOT NULL DEFAULT '' CHECK(recall_requested IN ('','yes','no'));
ALTER TABLE recruitment_contacts ADD COLUMN second_email TEXT NOT NULL DEFAULT '' CHECK(second_email IN ('','yes','no'));
ALTER TABLE recruitment_contacts ADD COLUMN first_follow_up TEXT NOT NULL DEFAULT '' CHECK(first_follow_up IN ('','yes','no'));
ALTER TABLE recruitment_contacts ADD COLUMN campaign_status TEXT NOT NULL DEFAULT '' CHECK(campaign_status IN ('','to_contact','in_progress','abandoned'));
