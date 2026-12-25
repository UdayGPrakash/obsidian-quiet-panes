# The workflow Quiet Panes is built for

Quiet Panes is not a general-purpose file browser. It assumes one way of keeping notes and
makes that way fast. If you work like this, it will feel like the app was laid out for you.
If you prefer to browse by tags or the graph, Obsidian’s own views may serve you better.

## In one paragraph

You capture into an **Inbox**, file notes into a **set of folders**,
**pin what needs your attention**, keep **favourites one click away**, and start
each day from a **daily note**. You read and write one note at a time, and you find things
by where they live or by searching, not by browsing a graph or a tag tree.

## The pieces

| You do this | Quiet Panes calls it | In your vault it is |
| --- | --- | --- |
| Jot something down without deciding where it goes | **Inbox** | a note at the top level of the vault |
| Group work by broad kind | **Top-level folder** | a top-level folder |
| Keep the notes for one project or topic together | **Subfolder** | a folder at any depth below a top-level folder |
| Put a note in front of you until you have dealt with it | **Pinned** | `pinned: true` in the note |
| Keep the things you come back to again and again close | **Favourites** | `favorite: true` in the note |
| Start the day, log as you go | **Today** | your daily note; Quiet Panes can also open weekly, monthly and quarterly notes with Periodic Notes |

Nothing is stored outside your notes and folders except the order of pinned notes and the
icons you give subfolders. Stop using the plugin and the structure is still plain folders.

## Pinned and Favourites are different things

- **Pinned is temporary and demanding.** You pin a note because you have to come back and
  take care of it. It stays in your face until you unpin it.
- **Favourites are permanent and quiet.** They are the notes you like having one click away.
  Nothing about them asks for attention, and they keep their normal place in their folder.

## It fits PARA, and things like it

[PARA](https://fortelabs.com/blog/para/) sorts everything into Projects, Areas, Resources
and Archives. That maps directly:

    Inbox                    notes at the top level, waiting to be filed
    Projects/                top-level folder
      Website relaunch/      subfolder
        Research/            subfolder
          Interviews/        another level
      Hiring/                subfolder
    Areas/                   top-level folder
      Health/                subfolder
      Meetings/              subfolder
    Resources/               top-level folder
      Recipes/               subfolder
    Archive/                 top-level folder, or list it under Hidden folders to keep it out of sight

The same shape suits any scheme with a few broad categories and one level beneath them:
Johnny.Decimal areas and categories, a folder per client with a folder per engagement, a
folder per course with a folder per module.

## Look at one folder or the whole project

Use the arrow beside a folder to expand or collapse its subfolders. The arrow changes
what you see in the sidebar, not which notes are listed. Click **Website relaunch**
to see notes from the project itself, **Research**, and **Interviews** in one list.
Click **Interviews** to narrow the list. A note from deeper down shows its location.

Empty folders are visible. Folders in **Hidden folders** and their contents stay out
of the navigator and folder lists. **Inbox** still shows only the notes at the vault root.

Use **+** beside **Folders** to create a subfolder directly inside the selected folder,
at any depth. The menu names its exact destination. From **Inbox**, select a folder
first to enable that option. A new top-level folder always goes at the vault root. To create a
note, use the compose button above the note list.

## A day with it

1. **Open Today.** The daily note is the top row of the sidebar. Write the plan there.
2. **Deal with what is pinned.** Pinning means "this needs me". A pinned note shows in the
   sidebar and leads the list of its own folder, so it is in front of you wherever you
   look. Unpin it when it is handled.
3. **Capture into the Inbox.** New thoughts go in as top-level notes. Don't file yet.
4. **Go back to Favourites.** Notes you return to again and again: checklists, reference
   tables, people notes. Favourites stay in the sidebar and do not change the list order.
5. **File when the Inbox gets long.** Drag notes from the list onto the folder where you want them.
6. **Find by place or by search.** Click a folder to see its notes and its subfolders’
   notes, with previews; or search titles and text.

## What it does not try to do

- **Tag-first organisation.** Tags work as they always do in Obsidian, but the navigator
  is organised by folder.
- **Graph or backlink exploration.** Use Obsidian's own views for those.
- **Many notes side by side.** The layout is built around one note at a time. Obsidian's
  tabs and splits still work; the navigator follows whichever note is active.
- **Tasks, kanban, databases.** Checklists in notes are supported; task management is not.

## Adjusting it

Every part of the layout has a switch under **Settings → Quiet Panes**. Don't use daily
notes? Turn off Today. Don't pin? Turn off Pinned. Templates or an archive cluttering the
list? Add them to Hidden folders.
