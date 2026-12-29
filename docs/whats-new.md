# What's New

Each release, in plain terms — what changed for you, newest first.

Worship Studio checks for updates on its own and asks before installing anything. Nothing updates
behind your back, and never mid-service.

::: tip Looking for the technical detail?
Every release on the [Releases page](https://github.com/jeyeager65/WorshipStudio/releases) links a
full list of changes, down to the individual commit.
:::

## 0.9.2

::: warning Update every computer before using what's new
Computers on different versions can still share a library, but one running 0.9.1 or earlier removes
page numbers from a service it saves, and the topic and order from an announcement it saves. It also
can't show the longer scripture references. Saving Settings on one also puts the new page number
and blank slide settings back to how they started.
:::

**New**

- **Announcements, one Sunday at a time.** The [Announcements](/announcements) page opens on next
  Sunday and shows what will print on that bulletin, instead of a list of everything you've ever
  entered. Drag announcements into the order you want, and look ahead or back with the arrows.
- **Upcoming starts with a date, Announcements with a topic.** That's all there is to choosing where
  something goes. The date or topic prints in bold, and on the day itself an event says "Today".
- **No more made-up end dates.** An announcement stays on until you take it off, and an event drops
  off by itself once it's over. If it's too early to mention an event, take it off until a later
  Sunday and it comes back by itself.
- **Page numbers for the Bibles in your seats.** Give a passage its [page
  number](/scripture#page-numbers) and the bulletin prints it after the reference. You can also show
  it on screen, separately for Full Text and Reference Only slides.
- **Longer scripture references.** Skip verses, take in whole chapters, or read from several chapters
  of a book, as in "John 3:16-17; 4; 5:3". The slide names the part being read.
- **A blank slide between items.** The words now clear when an item ends, leaving the background up
  until you press Next again. The service opens and ends on one too. If you'd rather go straight to
  the next item, turn it off in [Settings → Presenting](/settings). See
  [Presenting](/presenting#a-blank-between-items).
- **Jump to an item from the keyboard.** Pick it with the up and down arrows, then press Enter to put
  it on screen. In a sermon, [Shift with the arrows](/presenting#moving-around-in-a-sermon) picks a
  passage or point.
- **See a song's slides while you edit it.** The [song editor](/songs#see-how-the-slides-break) shows
  how each verse will look on screen as you type. It also points out a long line that's making a
  whole verse small, so you can split it. **Edit Song** in a service takes you straight there and
  back.
- **Video tutorials.** Six short, narrated walkthroughs cover a quick tour, building a service,
  adding a song, presenting on Sunday, setting up another computer and bulletin announcements. Find
  them under [Video Tutorials](/tutorials) in Help.

**Improved**

- **From the bulletin to its announcements and back.** Edit Announcements opens the same Sunday, and
  Back to Bulletin returns you to where you were.
- **A sermon's bulletin note prints after its main passage** instead of replacing it.
- **The Lord's Supper has its own icon** in the Modern bulletin.

**Fixed**

- The Modern bulletin left out a song's label and note when it came straight after another song, so
  "The Lord's Supper" or "Closing Song" could go missing.
- An event could keep printing after it was over if its Through date had been cleared.
- After Blank Screen, Next did nothing and Previous jumped to the end of the service. Both now carry
  on from where you were.
- KJV passages that crossed into another chapter could show their verses out of order.
- On Reference Only slides, a long list of books could run into the bar at the bottom.

## 0.9.1

**New**

- **Video is yours to drive.** A video goes on screen paused on its first frame instead of
  starting by itself. Play, pause, jump back to the start or to any point from the bar along the
  bottom, or press <kbd>Space</kbd>. A phone set up as a remote gets Play/Pause too.
- **A video keeps its place.** Move on by accident and come back, and it picks up where it was —
  paused, ready to carry on. Blank Screen and Background Only pause it and resume it afterwards.

**Improved**

- **A clearer bar for running the service.** Next is the obvious button, and both Previous and
  Next say exactly where they go — just "Verse 3" within a song, and "Next item" with its name
  when the next press moves on to something else. Whether you're live shows as a red line along
  the top of the bar. It also lays itself out properly on narrow windows and tablets.
- **Scripture shows its verses to you, not a page count to the room.** The congregation sees the
  passage and the translation; you see which verses are on each slide, such as "Romans 8:28-39
  (31–35)", with what comes next.
- **Videos and images go by their names** on the bar and the phone remote, instead of all being
  called "Video".
- **Background Only on a video** shows the background of a nearby slide instead of going dark.
- **A copied bulletin takes on the font** of the email or document you paste it into.

**Fixed**

- With monitors at different scaling settings, the presentation could open on the wrong screen.
  Identify now labels each screen correctly, and the display list shows real resolutions.
- Starting a presentation from the phone remote could fail and open the display picker.

## 0.9.0

The first public release, so this is an introduction rather than a list of changes.

::: warning Still early
Worship Studio is complete enough to plan and run a real service end to end, and still early
enough that things may change between releases and rough edges are likely. Keep a backup of your
library, as you would with anything holding work you can't easily redo.

One known gap — the **Dropbox** side of the cloud connection is written but has never been tested
against the live API. OneDrive is the path in real use. See [Cloud Setup](/cloud-setup).
:::

Worship Studio plans a service and presents it live from one place. You build the order of
worship — songs, scripture, slides, media, announcements, the sermon — and the same screen
runs it on Sunday, with Next/Previous stepping through every slide in order. No exporting, no
second program, no rebuilding the same service in two tools.

**What comes with it**

- A **song library** with reusable lyric blocks, so an arrangement is chosen per service without
  copying the song.
- **Scripture** in KJV out of the box, needing no account or connection. The ESV is available
  through Crossway's own API, and many other translations through api.bible — both free to sign
  up for and free at the scale a church uses them. Long passages split themselves across slides
  at verse boundaries.
- **Slides** for announcements and anything else, including a pre-service loop that advances on a
  timer.
- **Video plays inside the service**, as an ordinary item in the running order — no switching to
  another program and no scrambling back afterwards. And when you do want another program,
  **PowerPoint or anything else can be handed off to in place**: it launches at its point in the
  order of worship and hands control back, rather than sitting outside the service entirely.
- **People and roles**, so who is serving each week is planned alongside what is being sung, and a
  printed **bulletin** and **serving schedule** come out of the same service you already built.
- **Presentation themes** — backgrounds and text styling applied by content type, so scripture and
  songs can look different without setting either one by hand.

**Where it runs.** A Windows app for the machine that drives the screen, and any browser for
everything else — planning from a laptop, or a tablet on the platform. All three work against one
library that syncs through your own Dropbox or OneDrive. Your files stay yours; there is no Worship
Studio server in the middle.

**Start here.** [Installation](/installation) covers the three ways to run it and which fits where.
[Getting Started](/getting-started) walks through first-time setup. If a tablet or a Mac on Safari
needs to reach the library, [Cloud Setup](/cloud-setup) covers the one-time account setup that
makes it possible.

Or [try the demo](https://jeyeager65.github.io/WorshipStudio/app/?demo=1) — the real app on
made-up sample data, nothing to install and nothing connected.
