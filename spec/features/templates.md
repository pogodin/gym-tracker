# Templates (TP)

A template (shown as "program" in the UI) is a named, ordered list of exercises, for example "Push Day".

- **TP-1 (Must)** Create, rename, delete templates; add, remove and reorder exercises in a template. *(exists)*
- **TP-2 (Must)** **Duplicate** a template: creates an independent copy ("Push Day (copy)") that can be changed without affecting the original.
- **TP-3 (Must)** Every saved change to a template creates a new **version**. The user can see the version list (date, what changed) and restore an older version; restoring creates a new version, nothing is lost.
- **TP-4 (Must)** Deleting a template **never** deletes workouts done with it. The template goes to the trash (HI-5) and history keeps showing its name. *(fixes the current cascade-delete bug)*
- **TP-5 (Must)** Exercises are free-text names, reused across templates: typing suggests exercises the user already has. Each exercise has a type: barbell, dumbbell/machine, bodyweight, timed (drives WR-11, WR-17, WR-18).
