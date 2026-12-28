-- POSTGRES_DB above already creates "cargo360"; this adds the second database
-- used by pytest (08-architecture.md §4/§5: TEST_DATABASE_URL -> cargo360_test).
CREATE DATABASE cargo360_test OWNER cargo360;
