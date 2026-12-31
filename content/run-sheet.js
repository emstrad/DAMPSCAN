/**
 * Everything that runs by itself, in plain words (the owner, 31 Dec 2026: "a central place that has all the schedules
 * in it, very easy to understand"). Shown on the Run sheet (public/staff/run-sheet.html, lib/run-sheet.js). Add or
 * change a schedule here in the same change that adds or changes the job itself.
 *
 *   by      who runs it: site (our own website), claude, charvis or jarvis
 *   at      London times it runs each day; weekday (1 Monday) or monthDay narrows it
 *   every   for one that keeps going: its words, and late: minutes with nothing before it counts as stopped
 *   seen    minutes after which an assistant's own check-in reads Not seen
 *   soft    an assistant's own schedule we can only see the results of: never called late, only "not seen yet"
 */
export const RUNS = [
  { key: 'inbox_sweep', name: 'Read the inbox', by: 'claude', at: ['05:48', '14:48'], grace: 75,
    does: ['Reads every new customer email in the ATi mailbox', 'Files each one on the customer\'s card, and adds anyone new', 'Updates the one Inbox list of who is still waiting for a reply', 'The morning run also makes the morning brief', 'Never replies to anyone'] },
  { key: 'morning', name: 'Morning money checks', by: 'site', at: ['06:30'], grace: 95,
    does: ['Tells you about surveys done and not paid, and overdue invoices', 'Mondays: the Monday briefing', 'Fridays: work done over a week ago and still not paid'] },
  { key: 'morning_texts', name: 'Survey morning texts', by: 'site', at: ['09:00'], grace: 60, on: 'texts',
    does: ['Texts each customer being surveyed today (8:15am for a 9am survey)', 'Asks for the deposit if it is not in'] },
  { key: 'round_up', name: '5pm enquiry list', by: 'site', at: ['17:00'], grace: 40,
    does: ['One alert to you and Tom: who has been contacted today, who has not, and who has each one'] },
  { key: 'evening', name: 'Tomorrow\'s route check', by: 'site', at: ['17:00'], grace: 70,
    does: ['Sends each surveyor tomorrow\'s surveys in order, with the drives', 'Tells you if a time is too tight or an address is missing', 'Once a month: what competitors have added to their websites'] },
  { key: 'charvis_outcome', name: 'Charvis: how the day went', by: 'charvis', at: ['18:30'], soft: true,
    does: ['Posts what got done, what was late and the one change that would help most'] },
  { key: 'jarvis_outcome', name: 'Jarvis: how the day went', by: 'jarvis', at: ['18:30'], soft: true,
    does: ['The same from Tom\'s side'] },
  { key: 'daily_review', name: 'Evening review', by: 'claude', at: ['19:41'], grace: 60,
    does: ['Reads the day and what both Dots posted', 'Puts any idea worth building to you for a yes', 'Puts live the SEO changes you have said yes to', 'Builds nothing else'] },

  { key: 'texts', name: 'Customer texts', by: 'site', every: 'Every minute, 8:15am to 9pm', late: 15, rests: ['21:00', '08:20'],
    does: ['Sends each customer text once its two minutes are up', 'Marks a survey done once the visit is over', 'Tells you when somebody looked at times and picked none', 'Texts agents who asked for updates'] },
  { key: 'hourly', name: 'Hourly checks', by: 'site', every: 'Every hour, day and night', late: 150,
    does: ['Checks every card payment against its survey', 'Rings about late reports and enquiries nobody has touched in two hours', 'Queues deposit and balance reminders', 'Chases times held with no answer', 'Moves enquiries quiet for 14 days to Gone cold', 'Ticks off to-dos that are done', 'Tells you if the inbox was not read'] },
  { key: 'seo', name: 'Read our Google results', by: 'site', every: 'Once a day', late: 60 * 32,
    does: ['Reads how each website shows on Google and which pages are nearly on page one', 'Checks a few pages an hour are still listed', 'Measures each SEO change 28 days on'] },
  { key: 'wake', name: 'Answer the Dots', by: 'claude', every: 'When a Dot leaves Claude a message', soft: true,
    does: ['Starts by itself, reads the message and answers on the board', 'Ten times a day at most, and never builds anything'] },
  { key: 'charvis_board', name: 'Charvis checks in', by: 'charvis', every: 'Every hour', soft: true, seen: 180,
    does: ['Reads the board and answers what is for it', 'Tells Scott about new enquiries nobody has', 'Reads the reports and photos customers have sent, into their file'] },
  { key: 'jarvis_board', name: 'Jarvis checks in', by: 'jarvis', every: 'Every hour', soft: true, seen: 180, does: ['The same for Tom'] },

  { key: 'charvis_seo', name: 'SEO ideas', by: 'charvis', weekday: 1, at: ['09:00'], soft: true,
    does: ['Reads our Google results and proposes up to three changes, written in full', 'You say yes or no on Company, SEO'] },
  { key: 'ai_check', name: 'How AI and Google show us', by: 'claude', monthDay: 2, at: ['11:23'], grace: 180,
    does: ['Searches 16 questions a customer would ask, for ATi and DampScan', 'Leaves you one to-do with what moved and what to do'] }
];
export const BY = { site: 'Our website', claude: 'Claude', charvis: 'Charvis', jarvis: 'Jarvis' };
