/* ============================================================
   Liyuan Circle · Seed data (src/core/seed.js)
   Owner: Gao Longqing (A)
   Exports createSeed(now) → { users, follows, posts, meta }
   All timestamps are generated relative to now, so the demo always shows "minutes/hours ago".
   Default password for all seed accounts: Campus@2027
   ============================================================ */

  var HOUR = 3600 * 1000;
  var DAY = 24 * HOUR;

  /**
   * Build a fresh set of seed data
   * @param {number} [now] base timestamp (defaults to the current time)
   */
  export function createSeed(now) {
    now = typeof now === 'number' ? now : Date.now();
    var ago = function (h) { return Math.round(now - h * HOUR); };

    /* ---------------- Users (8) ---------------- */
    var users = [
      {
        id: 'u_admin',
        studentId: 'admin',
        passwordHash: '946f77f2949ae9abc12c36790495005a625dc11e9bbbf7b14deeb76463bbccb4',
        salt: '9f2c1a7b4e6d8031a5c7e9b2d4f60813',
        nickname: 'Administrator',
        avatar: '',
        bio: 'Liyuan Circle community administrator, keeping content and order in check.',
        tags: ['Administrator', 'Community guardian'],
        role: 'admin',
        createdAt: ago(24 * 30),
        lastActiveAt: ago(2),
        visitCount: 12,
        banned: null,
        loginFail: { count: 0, lockedUntil: 0 }
      },
      {
        id: 'u01',
        studentId: '2024150101',
        passwordHash: '6c313166d467f09fdd07d464d45c8ba854806040d33094a16992415751f60966',
        salt: '3b7e1d9a5c2f8046b1d3e7a9c5f20248',
        nickname: 'Lin Xiaoman',
        avatar: 'assets/avatars/a01.jpg',
        bio: 'School of Journalism & Communication · Photography Club | Collecting campus light through the lens',
        tags: ['Photography', 'Citywalk', 'Coffee'],
        role: 'student',
        createdAt: ago(24 * 60),
        lastActiveAt: ago(1),
        visitCount: 9,
        banned: null,
        loginFail: { count: 0, lockedUntil: 0 }
      },
      {
        id: 'u02',
        studentId: '2024150102',
        passwordHash: '055241cbe15739489e75acb4b22dc619dfa117e20ce17903a608f5f6fcd7ee8b',
        salt: '6a4c8e0f2b7d9135c8e0a2b4d6f7193a',
        nickname: 'Chen Yu',
        avatar: 'assets/avatars/a02.jpg',
        bio: 'College of Computer Science & Software Engineering · Sophomore | Night runner & tech fan',
        tags: ['Night running', 'Tech', 'Photography'],
        role: 'student',
        createdAt: ago(24 * 58),
        lastActiveAt: ago(3),
        visitCount: 7,
        banned: null,
        loginFail: { count: 0, lockedUntil: 0 }
      },
      {
        id: 'u03',
        studentId: '2024150103',
        passwordHash: '829e265bef3bf8816f2700802c2a8ea9466a58b8db4037f9bfc9104e37cc9dc3',
        salt: 'c1d5f9a3b7e20648d3f7a1c5e9b0246c',
        nickname: 'Zhou Yuan',
        avatar: 'assets/avatars/a06.jpg',
        bio: 'School of Architecture & Urban Planning | Weekends split between the library and galleries',
        tags: ['Calligraphy & painting', 'Reading', 'Exhibitions'],
        role: 'student',
        createdAt: ago(24 * 55),
        lastActiveAt: ago(5),
        visitCount: 11,
        banned: null,
        loginFail: { count: 0, lockedUntil: 0 }
      },
      {
        id: 'u04',
        studentId: '2024150104',
        passwordHash: '7bbbf84110b85ba18a1a9b869adaeb2a37e34ad0145881c6d0fdfec990b2063e',
        salt: '8e2a6c0b4d8f1357a9c1e3b5d7f9246a',
        nickname: 'Xu Zhixia',
        avatar: 'assets/avatars/a04.jpg',
        bio: 'College of Foreign Languages | Member of the Cat Society, part-time cat servant',
        tags: ['Cats', 'Journaling', 'Coffee'],
        role: 'student',
        createdAt: ago(24 * 52),
        lastActiveAt: ago(4),
        visitCount: 6,
        banned: null,
        loginFail: { count: 0, lockedUntil: 0 }
      },
      {
        id: 'u05',
        studentId: '2024150105',
        passwordHash: 'f5e03b449b28b35f4267db9b046b9027c03dc903c6186b865a4cf7b7f1e896e3',
        salt: '1f3b5d7a9c2e4680b3d5f7a9c1e23648',
        nickname: 'Liang Yiming',
        avatar: 'assets/avatars/a05.jpg',
        bio: 'College of Mechatronics & Control Engineering | Obsessive desk organizer',
        tags: ['Tech', 'Study', 'Music'],
        role: 'student',
        createdAt: ago(24 * 50),
        lastActiveAt: ago(9),
        visitCount: 4,
        banned: null,
        loginFail: { count: 0, lockedUntil: 0 }
      },
      {
        id: 'u06',
        studentId: '2024150106',
        passwordHash: '14330c6bac6866a20e44b118d787bd3e7416a4b5b580c1ae21b059ec97bb74f4',
        salt: '5d9f1b3e7a2c6480d5f9b1e3a7c2536d',
        nickname: 'Su He',
        avatar: 'assets/avatars/a07.jpg',
        bio: 'School of Humanities | Reading slowly, living slowly',
        tags: ['Reading', 'Tea', 'Journaling'],
        role: 'student',
        createdAt: ago(24 * 48),
        lastActiveAt: ago(7),
        visitCount: 8,
        banned: null,
        loginFail: { count: 0, lockedUntil: 0 }
      },
      {
        id: 'u07',
        studentId: '2024150107',
        passwordHash: '902e8ff0f5930034b45942a6c417773fe817029b609e195db73dca1869a7a92c',
        salt: 'a7c1e3b5d9f24680c3e5a7b9d1f2648e',
        nickname: 'Gu Bei',
        avatar: 'assets/avatars/a03.jpg',
        bio: 'College of Management | Weekend urban explorer',
        tags: ['Citywalk', 'Travel', 'Photography'],
        role: 'student',
        createdAt: ago(24 * 46),
        lastActiveAt: ago(12),
        visitCount: 5,
        banned: null,
        loginFail: { count: 0, lockedUntil: 0 }
      }
    ];

    /* ---------------- Follow relationships (7 mutual pairs) ---------------- */
    var follows = [
      /* u01 → u02, u03, u04, u06 */
      { followerId: 'u01', followeeId: 'u02', createdAt: ago(24 * 20) },
      { followerId: 'u01', followeeId: 'u03', createdAt: ago(24 * 18) },
      { followerId: 'u01', followeeId: 'u04', createdAt: ago(24 * 16) },
      { followerId: 'u01', followeeId: 'u06', createdAt: ago(24 * 15) },
      /* u02 → u01, u04, u05 */
      { followerId: 'u02', followeeId: 'u01', createdAt: ago(24 * 20) },
      { followerId: 'u02', followeeId: 'u04', createdAt: ago(24 * 14) },
      { followerId: 'u02', followeeId: 'u05', createdAt: ago(24 * 12) },
      /* u03 → u01, u06 */
      { followerId: 'u03', followeeId: 'u01', createdAt: ago(24 * 18) },
      { followerId: 'u03', followeeId: 'u06', createdAt: ago(24 * 13) },
      /* u04 → u01, u02, u07 */
      { followerId: 'u04', followeeId: 'u01', createdAt: ago(24 * 16) },
      { followerId: 'u04', followeeId: 'u02', createdAt: ago(24 * 14) },
      { followerId: 'u04', followeeId: 'u07', createdAt: ago(24 * 11) },
      /* u05 → u02, u01 */
      { followerId: 'u05', followeeId: 'u02', createdAt: ago(24 * 12) },
      { followerId: 'u05', followeeId: 'u01', createdAt: ago(24 * 10) },
      /* u06 → u01, u03, u04 */
      { followerId: 'u06', followeeId: 'u01', createdAt: ago(24 * 15) },
      { followerId: 'u06', followeeId: 'u03', createdAt: ago(24 * 13) },
      { followerId: 'u06', followeeId: 'u04', createdAt: ago(24 * 9) },
      /* u07 → u01, u04 */
      { followerId: 'u07', followeeId: 'u01', createdAt: ago(24 * 11) },
      { followerId: 'u07', followeeId: 'u04', createdAt: ago(24 * 11) }
    ];

    /* Helper to build an image entry (local seed image, kind = upload) */
    function img(file) {
      return { src: 'assets/seed/' + file + '.jpg', kind: 'upload' };
    }

    /* ---------------- Posts (18) ---------------- */
    var posts = [
      {
        id: 'p01',
        authorId: 'u01',
        content: 'Stepped out of Zhiyi Building at dusk and looked up to find a whole sky of orange-scented sunset. The evening breeze was so gentle — perfect for a slow walk back to the dorm.',
        images: [img('s02')],
        coverIndex: 0,
        topics: ['CampusSunset', 'Snapshots'],
        visibility: 'public',
        createdAt: ago(3),
        updatedAt: ago(3),
        likes: ['u02', 'u03', 'u04', 'u06'],
        favorites: ['u04'],
        reposts: [{ userId: 'u02', createdAt: ago(2.5) }],
        comments: [
          { id: 'c_p01_1', authorId: 'u02', content: 'This is gorgeous! Where did you take it?', image: '', createdAt: ago(2.6) },
          { id: 'c_p01_2', authorId: 'u01', content: 'Looking west from the corridor of Wenke Building — get there before six and you will catch it!', image: '', createdAt: ago(2.2) }
        ],
        status: 'normal'
      },
      {
        id: 'p02',
        authorId: 'u03',
        content: 'Spent the whole afternoon at the window seat on the fourth floor of the library, finished two chapters and outlined next week\'s reading report.\nThe light fell right across the pages; it was so quiet that all I could hear was turning pages.',
        images: [img('s11'), img('s12')],
        coverIndex: 0,
        topics: ['Library', 'StudyCheckin'],
        visibility: 'public',
        createdAt: ago(6),
        updatedAt: ago(6),
        likes: ['u01', 'u04', 'u06', 'u07'],
        favorites: ['u01', 'u06'],
        reposts: [],
        comments: [
          { id: 'c_p02_1', authorId: 'u06', content: 'The window seats on the fourth floor really are a hidden gem!', image: '', createdAt: ago(5.4) },
          { id: 'c_p02_2', authorId: 'u04', content: 'Where did you get that teacup? Asking for a friend~', image: '', createdAt: ago(5.1) }
        ],
        status: 'normal'
      },
      {
        id: 'p03',
        authorId: 'u04',
        content: 'The orange cat behind the library actually came over and rubbed against me today! A round little thing sunbathing by the wooden fence — my heart just melted. 🐱 Please keep your voice down when you pass by so it does not get scared.',
        images: [img('s09')],
        coverIndex: 0,
        topics: ['CampusCats', 'HealingMoments'],
        visibility: 'public',
        createdAt: ago(9),
        updatedAt: ago(9),
        likes: ['u01', 'u02', 'u03', 'u05', 'u06'],
        favorites: ['u01', 'u02', 'u06'],
        reposts: [{ userId: 'u06', createdAt: ago(8) }],
        comments: [
          { id: 'c_p03_1', authorId: 'u01', content: 'Is that the orange cat called "Niangao"? I have fed it too', image: '', createdAt: ago(8.5) },
          { id: 'c_p03_2', authorId: 'u04', content: 'Yes yes, that\'s Niangao! Seems like it gained another round lately 😂', image: '', createdAt: ago(8.2) },
          { id: 'c_p03_3', authorId: 'u06', content: 'Bringing a cat treat tomorrow to bump into it', image: '', createdAt: ago(7.8) }
        ],
        status: 'normal'
      },
      {
        id: 'p04',
        authorId: 'u01',
        content: 'Visited the museum this weekend. The folding fans in the special exhibition are far more intricate than I imagined — the gilded lines on the ribs glow under the lights. Walked through the old street nearby afterwards; a slow-paced day.',
        images: [img('s05')],
        coverIndex: 0,
        topics: ['Exhibitions', 'WeekendPlans', 'Citywalk'],
        visibility: 'public',
        createdAt: ago(14),
        updatedAt: ago(14),
        likes: ['u03', 'u06', 'u07'],
        favorites: ['u03'],
        reposts: [{ userId: 'u03', createdAt: ago(12) }],
        comments: [
          { id: 'c_p04_1', authorId: 'u03', content: 'I want to see this exhibition too! How long does it run?', image: '', createdAt: ago(13) },
          { id: 'c_p04_2', authorId: 'u01', content: 'Until the end of the month — fewer people on weekdays~', image: '', createdAt: ago(12.6) }
        ],
        status: 'normal'
      },
      {
        id: 'p05',
        authorId: 'u05',
        content: 'Tidied up my desk and put the headphones and everyday bits back in their places. A clean desk really does make coding more efficient. Any fellow desk-setup fans here?',
        images: [img('s14')],
        coverIndex: 0,
        topics: ['TechFinds', 'DeskSetup'],
        visibility: 'public',
        createdAt: ago(20),
        updatedAt: ago(20),
        likes: ['u02', 'u03', 'u07'],
        favorites: ['u02'],
        reposts: [],
        comments: [
          { id: 'c_p05_1', authorId: 'u02', content: 'Same headphones! The noise cancelling is really top-notch', image: '', createdAt: ago(19) },
          { id: 'c_p05_2', authorId: 'u05', content: 'High five 🤝', image: '', createdAt: ago(18.5) }
        ],
        status: 'normal'
      },
      {
        id: 'p06',
        authorId: 'u04',
        content: 'Took my canvas bag and a latte to the library after class to return the essay collection I had borrowed for two weeks. Ended up borrowing three more... The light at the café entrance was lovely, so I snapped a quick photo.',
        images: [img('s17')],
        coverIndex: 0,
        topics: ['Coffee', 'Reading', 'CampusDaily'],
        visibility: 'public',
        createdAt: ago(26),
        updatedAt: ago(26),
        likes: ['u01', 'u06'],
        favorites: ['u06'],
        reposts: [],
        comments: [
          { id: 'c_p06_1', authorId: 'u06', content: '"Ended up borrowing three more" is so real', image: '', createdAt: ago(25) }
        ],
        status: 'normal'
      },
      {
        id: 'p07',
        authorId: 'u03',
        content: 'Reading notes | "Inside the System", Chapter 3\n\n"Once you understand the logic behind local government behaviour, a lot of the news starts to make sense."\n\nMy biggest takeaway today: ask about the facts first, then make a judgement. Explaining complex things simply is a rare skill.\n\n— Written on an afternoon at the fourth-floor window seat of the library',
        images: [],
        coverIndex: 0,
        topics: ['ReadingNotes', 'Handwriting'],
        visibility: 'public',
        createdAt: ago(30),
        updatedAt: ago(30),
        likes: ['u01', 'u02', 'u06', 'u07'],
        favorites: ['u01', 'u06', 'u07'],
        reposts: [{ userId: 'u06', createdAt: ago(28) }],
        comments: [
          { id: 'c_p07_1', authorId: 'u06', content: 'Love this excerpt — already copied it into my journal', image: '', createdAt: ago(29) },
          { id: 'c_p07_2', authorId: 'u01', content: 'That window seat is practically your office now haha', image: '', createdAt: ago(27) }
        ],
        status: 'normal'
      },
      {
        id: 'p08',
        authorId: 'u02',
        content: 'The dorm projector finally came in handy! Watched an old movie with my roommate tonight, using the white wall as a screen — lights off and the atmosphere was perfect. Picture was a bit blurry, but it was fun.',
        images: [img('s16')],
        coverIndex: 0,
        topics: ['DormLife', 'Movies'],
        visibility: 'public',
        createdAt: ago(38),
        updatedAt: ago(38),
        likes: ['u04', 'u05', 'u07'],
        favorites: ['u05'],
        reposts: [],
        comments: [
          { id: 'c_p08_1', authorId: 'u05', content: 'Living well! Which projector is it?', image: '', createdAt: ago(36) },
          { id: 'c_p08_2', authorId: 'u02', content: 'An entry-level one — mostly just for fun~', image: '', createdAt: ago(35) }
        ],
        status: 'normal'
      },
      {
        id: 'p09',
        authorId: 'u01',
        content: 'Walked west along Shennan Boulevard and turned into the old town. Glass curtain walls and old eaves ended up in the same frame. This city always blends the new and the old together.',
        images: [img('s01'), img('s08')],
        coverIndex: 0,
        topics: ['Citywalk', 'CityPhotography'],
        visibility: 'public',
        createdAt: ago(46),
        updatedAt: ago(46),
        likes: ['u02', 'u03', 'u06', 'u07'],
        favorites: ['u02', 'u07'],
        reposts: [{ userId: 'u07', createdAt: ago(40) }],
        comments: [
          { id: 'c_p09_1', authorId: 'u07', content: 'Send me the route! I will walk it this weekend', image: '', createdAt: ago(44) },
          { id: 'c_p09_2', authorId: 'u01', content: 'I will tidy it into a journal post soon~', image: '', createdAt: ago(42) }
        ],
        status: 'normal'
      },
      {
        id: 'p10',
        authorId: 'u01',
        content: 'The moon gate in the garden works like a natural viewfinder — I peeked in before stepping through. White walls, grey bricks and bamboo shadows: every shot looks like a painting.',
        images: [img('s07')],
        coverIndex: 0,
        topics: ['Gardens', 'Photography'],
        visibility: 'public',
        createdAt: ago(54),
        updatedAt: ago(54),
        likes: ['u03', 'u04'],
        favorites: ['u03'],
        reposts: [],
        comments: [
          { id: 'c_p10_1', authorId: 'u03', content: 'Such steady composition — where exactly was this taken?', image: '', createdAt: ago(50) }
        ],
        status: 'normal'
      },
      {
        id: 'p11',
        authorId: 'u02',
        content: 'A set of night portraits I took of my roommate on campus, with street lamps as key light and a quick edit on my phone. Which one do you think works best as an avatar?',
        images: [img('s13')],
        coverIndex: 0,
        topics: ['CampusPortraits', 'NightShots'],
        visibility: 'public',
        createdAt: ago(60),
        updatedAt: ago(60),
        likes: ['u01', 'u04'],
        favorites: ['u01'],
        reposts: [],
        comments: [
          { id: 'c_p11_1', authorId: 'u01', content: 'Such gentle light! Just pull down the backlit rim a little more', image: '', createdAt: ago(58) },
          { id: 'c_p11_2', authorId: 'u04', content: 'Your roommate looks great~', image: '', createdAt: ago(57) }
        ],
        status: 'normal'
      },
      {
        id: 'p12',
        authorId: 'u04',
        content: 'Journal page | Little joys this week:\n① Niangao let me pet its head\n② Borrowed the book I wanted from the library\n③ Got a cup of hot cocoa on the way back from class\n\nGoing to print this week\'s photos and stick them into my journal this weekend. ✨',
        images: [img('s15')],
        coverIndex: 0,
        topics: ['Journaling', 'CampusDaily'],
        visibility: 'friends',
        createdAt: ago(72),
        updatedAt: ago(72),
        likes: ['u01', 'u06'],
        favorites: [],
        reposts: [],
        comments: [
          { id: 'c_p12_1', authorId: 'u01', content: 'Niangao ranks first haha, I want to pet it too', image: '', createdAt: ago(70) },
          { id: 'c_p12_2', authorId: 'u06', content: 'Hot cocoa and a rainy day is the best combo', image: '', createdAt: ago(66) }
        ],
        status: 'normal'
      },
      {
        id: 'p13',
        authorId: 'u06',
        content: 'Went to a water town with friends from the club this weekend. White walls and dark tiles line both sides of the canal, and rowing boats drift slowly past. Sat in a riverside teahouse all afternoon doing nothing but daydreaming.',
        images: [img('s03'), img('s04'), img('s10')],
        coverIndex: 0,
        topics: ['Citywalk', 'WaterTowns', 'WeekendPlans'],
        visibility: 'public',
        createdAt: ago(80),
        updatedAt: ago(80),
        likes: ['u01', 'u03', 'u07'],
        favorites: ['u07'],
        reposts: [{ userId: 'u07', createdAt: ago(78) }],
        comments: [
          { id: 'c_p13_1', authorId: 'u07', content: 'The colours are so soothing, like a postcard', image: '', createdAt: ago(76) },
          { id: 'c_p13_2', authorId: 'u01', content: 'Take me along next time!', image: '', createdAt: ago(75) }
        ],
        status: 'normal'
      },
      {
        id: 'p14',
        authorId: 'u07',
        content: 'Reorganised my album under "City wanderings" and realised how many new places I walked to in Shenzhen this year. Sorting the photos felt like walking those streets all over again.',
        images: [],
        coverIndex: 0,
        topics: ['AlbumSorting', 'LifeLogging'],
        visibility: 'public',
        createdAt: ago(96),
        updatedAt: ago(96),
        likes: ['u01', 'u02'],
        favorites: ['u01'],
        reposts: [],
        comments: [
          { id: 'c_p14_1', authorId: 'u01', content: 'Sorting albums really is addictive', image: '', createdAt: ago(94) }
        ],
        status: 'normal'
      },
      {
        id: 'p15',
        authorId: 'u05',
        content: 'After class at noon today, the sky between the teaching buildings was impossibly blue, with clouds brushed across it like a paintstroke. Good weather deserves to be recorded.',
        images: [img('s06')],
        coverIndex: 0,
        topics: ['CampusSnapshots', 'NiceWeather'],
        visibility: 'public',
        createdAt: ago(110),
        updatedAt: ago(110),
        likes: ['u01', 'u02', 'u03', 'u04', 'u06'],
        favorites: ['u01', 'u03'],
        reposts: [{ userId: 'u01', createdAt: ago(108) }],
        comments: [
          { id: 'c_p15_1', authorId: 'u04', content: 'Great weather for skipping class and soaking up the sun (not really)', image: '', createdAt: ago(109) },
          { id: 'c_p15_2', authorId: 'u02', content: 'Already set it as my wallpaper', image: '', createdAt: ago(107) }
        ],
        status: 'normal'
      },
      {
        id: 'p16',
        authorId: 'u03',
        content: 'Walking back from the study room at night, the street lamps were lighting up one by one and the shadows stretched long. Reminded me of a line: slow down, and you get there faster.',
        images: [],
        coverIndex: 0,
        topics: ['Night', 'Study'],
        visibility: 'public',
        createdAt: ago(134),
        updatedAt: ago(134),
        likes: ['u01', 'u06', 'u07'],
        favorites: ['u06'],
        reposts: [],
        comments: [
          { id: 'c_p16_1', authorId: 'u01', content: 'Such gentle words', image: '', createdAt: ago(132) }
        ],
        status: 'normal'
      },
      {
        id: 'p17',
        authorId: 'u02',
        content: 'Photo taken at the ancient city wall last autumn. It was windy, and the sunset stained the bricks warm yellow. Saving this one until I go again next year.',
        images: [img('s08')],
        coverIndex: 0,
        topics: ['Travel', 'AncientCityWall'],
        visibility: 'private',
        createdAt: ago(24 * 11),
        updatedAt: ago(24 * 11),
        likes: [],
        favorites: [],
        reposts: [],
        comments: [],
        status: 'normal'
      },
      {
        id: 'p18',
        authorId: 'u01',
        content: 'First day of the semester — the sky as seen from the corridor of the teaching building. New term, and I hope to have a little less anxiety and take a little more action.',
        images: [img('s02')],
        coverIndex: 0,
        topics: ['NewSemester', 'CampusDaily'],
        visibility: 'public',
        createdAt: ago(24 * 14),
        updatedAt: ago(24 * 14),
        likes: ['u02', 'u03', 'u04', 'u05', 'u06', 'u07'],
        favorites: ['u06', 'u07'],
        reposts: [{ userId: 'u03', createdAt: ago(24 * 13) }],
        comments: [
          { id: 'c_p18_1', authorId: 'u02', content: 'Let\'s keep it up this semester 💪', image: '', createdAt: ago(24 * 13.5) },
          { id: 'c_p18_2', authorId: 'u06', content: 'Sending "less anxiety, more action" to myself this semester', image: '', createdAt: ago(24 * 13) }
        ],
        status: 'normal'
      }
    ];

    return {
      users: users,
      follows: follows,
      posts: posts,
      meta: { version: 1, seededAt: now, seedLang: 'en' }
    };
  }
