import { PluginSettingTab, Setting } from 'obsidian';
import { THEMES, LIGHT_THEMES, DARK_THEMES } from './lib/themes.js';
import { FORMAT_BUTTONS, DENSITIES } from './lib/options.js';

export * from './lib/options.js';

export class QuietPanesSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl, plugin } = this;
    const s = plugin.settings;
    containerEl.empty();
    const heading = (name, desc) => {
      const h = new Setting(containerEl).setName(name).setHeading();
      if (desc) h.setDesc(desc);
    };
    const toggle = (name, desc, key, redraw) => new Setting(containerEl).setName(name).setDesc(desc)
      .addToggle((t) => t.setValue(s[key]).onChange(async (v) => {
        s[key] = v;
        await plugin.saveSettings();
        if (redraw) this.display();
      }));
    const choice = (name, desc, key, options) => new Setting(containerEl).setName(name).setDesc(desc)
      .addDropdown((d) => {
        for (const [id, label] of options) d.addOption(id, label);
        d.setValue(s[key]).onChange(async (v) => {
          s[key] = v;
          await plugin.saveSettings();
        });
      });

    heading('Appearance');
    toggle('Use Quiet Panes colours', 'Colour the whole window with a Quiet Panes palette: a softly tinted sidebar, with the note list and the note on one surface. Turn this off to keep your Obsidian theme; the Quiet Panes panes then take their colours from it.', 'skin', true);
    if (s.skin) {
      choice('Light palette', 'Used while Obsidian is in light mode.', 'lightTheme', LIGHT_THEMES.map((id) => [id, THEMES[id].label]));
      choice('Dark palette', 'Used while Obsidian is in dark mode.', 'darkTheme', DARK_THEMES.map((id) => [id, THEMES[id].label]));
    }
    choice('Density', 'Compact uses shorter rows, one-line previews and smaller buttons. Automatic switches to compact when the navigator or the note is short of room.', 'density', Object.entries(DENSITIES));

    heading('Sidebar', 'The left pane of the navigator.');
    toggle('Vault name', 'The vault name at the top, with the link to open another vault.', 'showHeader');
    toggle('Settings button', 'The button at the top that opens this page.', 'showSettingsButton');
    toggle('Today and periodic notes', 'Today, plus This Week, This Month and so on when the Periodic Notes plugin has them switched on.', 'showPeriods');
    toggle('Pinned', 'The list of pinned notes.', 'showPinned');
    toggle('Favourites', 'The list of favourite notes.', 'showFavourites');
    toggle('Note counts', 'The number of notes beside each stack and notebook.', 'showCounts');
    toggle('New button', 'The + beside “Notes”, for a new note, notebook or stack.', 'showNewStack');

    heading('Note list', 'The right pane of the navigator.');
    toggle('New note button', 'The round compose button above the list.', 'showNewNote');
    toggle('Search button', 'The round search button above the list.', 'showSearch');
    toggle('Pinned notes first', 'Pinned notes lead the list of their notebook, above newer notes.', 'pinnedFirst');
    toggle('Previews', 'The first lines of each note under its title.', 'showPreviews');
    toggle('Dates', 'When each note last changed.', 'showDates');
    toggle('Pin and favourite marks', 'The small pin and star on a note’s row.', 'showFlags');
    toggle('Notebook labels', 'In a stack’s list, the notebook each note comes from.', 'showLocation');

    heading('On a note');
    toggle('Pin button', 'In the top right of every note.', 'pinButton');
    toggle('Favourite button', 'In the top right of every note.', 'favouriteButton');
    toggle('Notebook chips under the title', 'Show where the note lives, under its title. Needs “Show inline title” in Obsidian’s Appearance settings.', 'chips');
    toggle('Daily note arrows', 'On a daily note: previous, next and Today, beside the chips.', 'dailyNav');
    toggle('Type [] for a checklist item', 'On an empty line, or straight after a list marker, typing [] starts a task.', 'taskShortcut');
    toggle('Formatting bar', 'A floating bar at the bottom of a note. Desktop and tablet only.', 'formatBar', true);
    if (s.formatBar) {
      for (const [id, label] of FORMAT_BUTTONS) {
        new Setting(containerEl).setName(label).setClass('qp-setting-sub')
          .addToggle((t) => t.setValue(s.formatButtons[id]).onChange(async (v) => {
            s.formatButtons = { ...s.formatButtons, [id]: v };
            await plugin.saveSettings();
          }));
      }
    }

    heading('Behaviour');
    toggle('Ribbon button', 'The Quiet Panes button in Obsidian’s left ribbon.', 'ribbonIcon');
    toggle('Follow the open note', 'When you open a note from somewhere else, show its notebook in the navigator.', 'followOpen');
    toggle('Open at startup', 'Bring the Quiet Panes navigator to the front when Obsidian starts.', 'openOnStart');
    new Setting(containerEl).setName('Hidden folders')
      .setDesc('One folder per line. Notes inside them stay out of the navigator and search. Folders starting with a dot and the attachments folder are always hidden.')
      .addTextArea((t) => {
        t.inputEl.rows = 4;
        t.setPlaceholder('Templates\nArchive/Old').setValue(s.hiddenFolders.join('\n')).onChange(async (v) => {
          s.hiddenFolders = v.split('\n').map((f) => f.trim()).filter(Boolean);
          await plugin.saveSettings();
        });
      });
  }
}
