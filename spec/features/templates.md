# Templates (TP)

A template (shown as "program" in the UI) is a named, ordered list of exercises, for example "Push Day".

- **TP-1 (Must)** Create, rename, delete templates; add, remove and reorder exercises in a template. *(exists)*
- **TP-2 (Must)** **Duplicate** a template: creates an independent copy ("Push Day (copy)") that can be changed without affecting the original.
- **TP-3 (Must)** Every saved change to a template creates a new **version**. The user can see the version list (date, what changed) and restore an older version; restoring creates a new version, nothing is lost.
- **TP-4 (Must)** Deleting a template **never** deletes workouts done with it. The template goes to the trash (HI-5) and history keeps showing its name. *(fixes the current cascade-delete bug)*
- **TP-5 (Must)** Exercises are free-text names, reused across templates: typing suggests exercises the user already has. Names are unique ignoring upper and lower case: "squat" and "Squat" are one exercise, also after two devices sync. Each exercise has a type: barbell, dumbbell/machine, bodyweight, timed (drives WR-11, WR-17, WR-18).
- **TP-6 (Must)** Typing also suggests exercises from a **built-in catalogue** of the popular barbell, dumbbell, machine, cable, kettlebell and bodyweight exercises (about 200), after the user's own. Among equally good matches the more popular exercise comes first. It works offline and finds an exercise by any word of its name or by another common name ("RDL"). Picking one sets its type. An exercise the user already has, also under another common name, is not offered twice. A name that is not in the catalogue can still be added as free text.
