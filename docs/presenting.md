# Presenting

Running the service live happens in the same [Service Workspace](/services) you planned it in —
there's no separate "presentation mode" to switch into and no export step. The order of worship
you built *is* the running order.

![Service Workspace — the order of service on the left with its edit button, a selected song's arrangement blocks in the middle under Change Song, Edit Arrangement and Edit Song, the live Presentation preview panel on the right, and the transport bar along the bottom with Previous, Background Only, Blank Screen and Next](/screenshots/service-workspace.webp)

## Before you start

**Start Presenting** is in the workspace's top bar. Two things can stand in the way, and both
explain themselves:

- **The readiness check.** Anything that would break mid-service — an unresolved scripture
  reference, a missing media file, a role nobody is assigned to — is listed first, with a
  click-through to fix each one. You can present anyway; it's a warning, not a lock.
- **No audience display.** On the desktop app, presenting needs a second screen; if it can't find
  one it offers the display picker rather than failing silently. See
  [Settings → Display Setup](/settings) to set which monitor is which ahead of time, and
  **Identify** to flash a screen if you're not sure. In a browser the audience output is a second
  window instead, which you send fullscreen to whichever monitor you choose — and on a single-screen
  tablet it simply takes over the screen.

## The transport bar

Once you're live, the transport bar runs along the bottom of the workspace.

| Control | Key | What it does |
| --- | --- | --- |
| **Previous** | <kbd>←</kbd> | Back one slide |
| **Next** | <kbd>→</kbd> | Forward one slide |
| **Blank Screen** | <kbd>B</kbd> | Hides everything. Press again to restore exactly where you were, or press Next to carry on |
| **Background Only** | <kbd>G</kbd> | Keeps the background, hides the words |
| **Play / Pause** | <kbd>Space</kbd> | Starts or pauses the live video (only while one is live) |

Previous and Next step through **every slide in the whole service** in order — verses, scripture
pages, announcement slides, media — not just the item you're looking at. Crossing from the last
slide of one item into the first of the next is automatic; you never have to "open" the next item.

Each button says where it goes. Within the item on screen that's just the part — **Verse 3** —
since the item's own name is already in the middle of the bar. When the next press would leave
it for another item, the button says **Next item** (or **Previous item**) and names it.

The bar's top edge shows whether you're presenting: **red while live**, a dim grey otherwise.

**Blank Screen** and **Background Only** are overrides, not edits. Neither changes the service,
and both remember where you were.

::: tip Why two different "hide" buttons
**Blank Screen** is for when attention should leave the screen entirely — a prayer, a baptism,
anything where a bright wall is a distraction. **Background Only** keeps the room's visual mood
while clearing the words, which suits a musical interlude or the moments around communion.
:::

## A blank between items

The words clear at the end of each item instead of staying up until the next one starts, and the
background stays on screen. It makes the operator's job one habit: **press Next when something ends,
and Next again when the next thing starts.**

- At the end of an item, Next says **Blank**. On the blank, it names the item coming up.
- Clicking an item or one of its slides still goes straight there.
- Lines that only print in the bulletin don't add a blank of their own, so one blank covers a song,
  a prayer and the wait for the reading.
- The service opens on a blank, so you can start presenting early and press Next when the first item
  begins.
- It ends on one too, so the last words don't stay up. To leave a closing slide on screen, don't
  press Next after it.
- There's no blank next to an external app.
- After a video or a full-screen image, the blank shows the background of the nearest slide that has
  one.

To go straight from one item to the next, turn off **Add a blank slide between service items** in
[Settings → Presenting](/settings). It's one setting for the whole church. Services themselves don't
change, so you can turn it on or off at any time.

::: warning Update every computer first
A computer running version 0.9.1 or earlier has no blanks. If you've turned them off, it also turns
them back on for everyone when it saves the library's settings.
:::

## Videos

A video goes live **paused on its first frame** — nothing plays until you say so. While it's live,
the middle of the transport bar becomes its controls: **Play/Pause**, **Back to start** (returns
to the first frame, paused), the time played and total length, and — where the bar has room — a
bar to jump to any point. The **Current** preview plays along, muted, so you can follow it without
looking up.

When a video finishes it holds on its last frame until you move on. **Blank Screen** and
**Background Only** both take it off the screen and pick up where it was when you turn them off —
playing again if it was playing.

Moving on never waits for a video — Next and Previous always work. A video you leave part-way
keeps its place while you're presenting, so an accidental Next is one Previous away from fixing:
it comes back where it was, **paused**, ready for <kbd>Space</kbd>. A video that had finished
starts over instead. Stopping the presentation forgets every place.

A full-screen video or image has no background of its own, so **Background Only** shows the
background of the nearest slide before it in the service instead — or the nearest one after it, if
nothing earlier has one — so the screen keeps the room's look rather than going dark. Only when no
slide in the service has a background does it go black.

The audience screen never shows video controls; the congregation sees only the video.

## Reading ahead while you present

The order of service list follows along on its own: as you move through the service, the item
being presented becomes the selected one, marked live so you can see at a glance where you are.

You can still click any other item to look at it — **that never changes what's on screen.** It's
there so you can work during a service: add a passage to the sermon while a song is up, check
what's coming, fix a typo three items ahead. The presentation stays exactly where you left it.

When you press Previous or Next again, the selection snaps back to whatever is live. So there's
no "getting lost" — moving the presentation is also how you get back to it.

## Moving around in a sermon

Next takes a sermon's passages and points in order. When the preacher goes back to one, or skips
ahead, you can go straight there:

1. Press <kbd>Shift</kbd>+<kbd>↑</kbd> or <kbd>Shift</kbd>+<kbd>↓</kbd> until the one you want is
   outlined in blue. What's on screen doesn't change.
2. Press <kbd>Enter</kbd> to show it from its first page.

Next then carries on from there. With a mouse, click a passage to open it, then click one of its
pages to show it. The passage on screen opens and scrolls into view as you go, unless you're editing
another one.

## Previews

Three thumbnails show the **previous**, **current**, and **next** slide, rendered by the same code
that draws the real audience output. What you see there is what the congregation sees, at a
smaller size — including the auto-fitted text size and where lines wrap.

## Auto-advance

Slide presentations can step themselves along on a timer, which is what an announcement loop
before the service needs — see [Slides](/slides). Set the interval and whether it loops on the
presentation itself, or override it per service item.

Auto-advance deliberately **stops at the end of its own item** rather than rolling into whatever
comes next. Moving from one part of the service to the next stays a decision you make.

## Controlling it from elsewhere

**From a phone or tablet.** Pair a device under [Settings → Remote Control](/settings) and it
becomes a remote: **View Only** mirrors the presentation screen, and **Full Control** adds
Previous/Next, the ability to jump to any slide, and Play/Pause and Back to start while a video is
live. Useful for a worship leader on the platform
who needs to see what's up without a sightline to the operator.

**From the audience window itself.** A phone or tablet with only one screen has nowhere to put an
operator view, so the slide *is* the control surface:

- **Tap the left third** — previous slide.
- **Tap the right third** — next slide.
- **Tap the middle** — a **Close** button appears in the bottom-left corner. It fades again after
  a few seconds.

Nothing is drawn over the slide the rest of the time, deliberately: with a tablet propped up in
front of the room, the congregation would otherwise be looking at a Close button all service. The
middle tap is how you get it back when you want it — the same reveal-then-fade behavior video
players use.

**Handing off to another app** *(Windows only)*. An External App item launches another program —
a video player, say — at that point in the service and can send it keystrokes. Set profiles up
under [Settings → External Apps](/settings).

## Other shortcuts

Beyond the transport keys above:

| Key | What it does |
| --- | --- |
| <kbd>↑</kbd> / <kbd>↓</kbd> | Select the previous/next item in the order of service (without changing what's live) |
| <kbd>Enter</kbd> | Show the selected item, starting at its first slide. Does nothing if it's already on screen |
| <kbd>Shift</kbd>+<kbd>↑</kbd> / <kbd>↓</kbd> | In a sermon, pick the previous/next passage or point. <kbd>Enter</kbd> shows it |
| <kbd>Ctrl</kbd>+<kbd>S</kbd> | Save |
| <kbd>Ctrl</kbd>+<kbd>Z</kbd> | Undo |
| <kbd>Ctrl</kbd>+<kbd>Y</kbd> | Redo |
| <kbd>F1</kbd> | Open this help |

On a Mac, use <kbd>Cmd</kbd> in place of <kbd>Ctrl</kbd>. Shortcuts stay out of the way while
you're typing in a text box.

::: tip Related
[Services](/services) covers building the order of worship in the first place;
[Presentation Themes](/themes) covers how the words and backgrounds look.
:::
