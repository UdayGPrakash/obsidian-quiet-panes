# The workflow Quiet Panes is built for

Quiet Panes is not a general-purpose file browser. It assumes one way of keeping notes and
makes that way fast. If you work like this, it will feel like the app was laid out for you.
If you don't, Obsidian's own file explorer, or a plugin built around tags or deep folder
trees, will serve you better.

## In one paragraph

You capture into an **Inbox**, file notes into a **shallow, two-level** set of folders,
**pin what needs your attention**, keep **favourites one click away**, and start
each day from a **daily note**. You read and write one note at a time, and you find things
by where they live or by searching, not by browsing a graph or a tag tree.

## The pieces

| You do this | Quiet Panes calls it | In your vault it is |
| --- | --- | --- |
| Jot something down without deciding where it goes | **Inbox** | a note at the top level of the vault |
| Group work by broad kind | **Stack** | a top-level folder |
| Keep the notes for one project or topic together | **Notebook** | a folder inside a stack |
| Put a note in front of you until you have dealt with it | **Pinned** | `pinned: true` in the note |
| Keep the things you come back to again and again close | **Favourites** | `favorite: true` in the note |
| Start the day, log as you go | **Today** | your daily note (and weekly, monthly, quarterly if you use Periodic Notes) |

Nothing is stored outside your notes and folders except the order of pinned notes and the
icons you give notebooks. Stop using the plugin and the structure is still plain folders.

## Pinned and Favourites are different things

- **Pinned is temporary and demanding.** You pin a note because you have to come back and
  take care of it. It stays in your face until you unpin it.
- **Favourites are permanent and quiet.** They are the notes you like having one click away.
  Nothing about them asks for attention, and they keep their normal place in their notebook.

## It fits PARA, and things like it

[PARA](https://fortelabs.com/blog/para/) sorts everything into Projects, Areas, Resources
and Archives. That maps directly:

    Inbox                    notes at the top level, waiting to be filed
    Projects/                stack
      Website relaunch/      notebook
      Hiring/                notebook
    Areas/                   stack
      Health/                notebook
      Meetings/              notebook
    Resources/               stack
      Recipes/               notebook
    Archive/                 stack, or list it under Hidden folders to keep it out of sight

The same shape suits any scheme with a few broad categories and one level beneath them:
Johnny.Decimal areas and categories, a folder per client with a folder per engagement, a
folder per course with a folder per module.

Two levels is a deliberate limit. A folder nested deeper still works: its notes appear in
the notebook above it, labelled with the subfolder they came from. But the sidebar will
not show a third level, because the workflow is to decide between a handful of notebooks,
not to navigate a tree.

## A day with it

1. **Open Today.** The daily note is the top row of the sidebar. Write the plan there.
2. **Deal with what is pinned.** Pinning means "this needs me". A pinned note shows in the
   sidebar and leads the list of its own notebook, so it is in front of you wherever you
   look. Unpin it when it is handled.
3. **Capture into the Inbox.** New thoughts go in as top-level notes. Don't file yet.
4. **Go back to Favourites.** Notes you return to again and again: checklists, reference
   tables, people notes. Favourites stay in the sidebar and do not change the list order.
5. **File when the Inbox gets long.** Drag notes from the list onto a notebook.
6. **Find by place or by search.** Click a stack to see everything in it, newest first,
   with previews; or search titles and text.

## What it does not try to do

- **Tag-first organisation.** Tags work as they always do in Obsidian, but the navigator
  is organised by folder.
- **Deep hierarchies.** More than two levels are flattened, as described above.
- **Graph or backlink exploration.** Use Obsidian's own views for those.
- **Many notes side by side.** The layout is built around one note at a time. Obsidian's
  tabs and splits still work; the navigator follows whichever note is active.
- **Tasks, kanban, databases.** Checklists in notes are supported; task management is not.

## Adjusting it

Every part of the layout has a switch under **Settings → Quiet Panes**. Don't use daily
notes? Turn off Today. Don't pin? Turn off Pinned. Templates or an archive cluttering the
list? Add them to Hidden folders.
