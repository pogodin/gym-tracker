-- A v1 database as the pre-spec app left it (user_version 0, weights in lb).
INSERT INTO day_templates (id, name, created_at, updated_at) VALUES
  (1, 'Push Day', 1700000000000, 1700000100000),
  (2, 'Leg Day', 1700000200000, 1700000200000);
INSERT INTO day_template_exercises (id, template_id, name, order_index) VALUES
  (1, 1, 'Bench Press', 0), (2, 1, 'Overhead Press', 1), (3, 2, 'Squat', 0);
INSERT INTO workout_sessions (id, template_id, started_at, completed_at) VALUES
  (1, 1, 1700100000000, 1700103600000),
  (2, 1, 1700200000000, NULL);
INSERT INTO session_exercises (id, session_id, name, order_index) VALUES
  (1, 1, 'Bench Press', 0), (2, 1, 'bench press ', 1), (3, 2, 'Overhead Press', 0);
INSERT INTO session_sets (id, exercise_id, set_number, weight, reps, completed) VALUES
  (1, 1, 1, 135, 8, 1), (2, 1, 2, 137.5, 6, 0), (3, 3, 1, NULL, 10, 0);
