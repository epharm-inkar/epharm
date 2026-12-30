-- INK-942, 30.12.2026: the owner of a course (a producer) signs in with a login and a password and watches how their own course
-- goes: what it consists of and how pharmacists pass it. A realm of its own: not an admin account, not a producer of merch.
CREATE TABLE course_partners (
    id             UUID         PRIMARY KEY,
    company        VARCHAR(160) NOT NULL,
    login          VARCHAR(64)  NOT NULL UNIQUE CHECK (login = lower(login)),
    password_hash  VARCHAR(100) NOT NULL,
    created_by     UUID         NOT NULL,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    last_seen_at   TIMESTAMPTZ
);

-- Which courses they see. A partner without a course cannot sign in: closing the last one closes the access.
CREATE TABLE course_partner_programs (
    partner_id UUID NOT NULL REFERENCES course_partners (id) ON DELETE CASCADE,
    program_id UUID NOT NULL REFERENCES training_programs (id) ON DELETE CASCADE,
    PRIMARY KEY (partner_id, program_id)
);
CREATE INDEX course_partner_programs_program_idx ON course_partner_programs (program_id);

CREATE TABLE course_partner_sessions (
    token_hash CHAR(64)    PRIMARY KEY,
    partner_id UUID        NOT NULL REFERENCES course_partners (id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX course_partner_sessions_partner_idx ON course_partner_sessions (partner_id);
