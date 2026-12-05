-- Remove gym (opt-in) module data and tables.
DELETE FROM "user_modules" WHERE "module_key" = 'gym';

DROP TABLE "gym_sets";
DROP TABLE "gym_session_exercises";
DROP TABLE "gym_sessions";
DROP TABLE "gym_routine_exercises";
DROP TABLE "gym_routine_days";
DROP TABLE "gym_routines";
DROP TABLE "gym_body_metrics";
DROP TABLE "gym_exercises";
