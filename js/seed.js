/* ============================================================
   荔园圈 · 种子数据（js/seed.js）
   负责人：高龙青（A）
   暴露 window.SY.createSeed(now) → { users, follows, posts, meta }
   时间戳全部相对 now 生成，保证演示时永远显示“几分钟/几小时前”。
   种子账号默认密码统一为：Campus@2027
   ============================================================ */

window.SY = window.SY || {};

(function () {
  'use strict';

  var HOUR = 3600 * 1000;
  var DAY = 24 * HOUR;

  /**
   * 生成一份全新的种子数据
   * @param {number} [now] 基准时间戳（默认当前时间）
   */
  function createSeed(now) {
    now = typeof now === 'number' ? now : Date.now();
    var ago = function (h) { return Math.round(now - h * HOUR); };

    /* ---------------- 用户（8 个） ---------------- */
    var users = [
      {
        id: 'u_admin',
        studentId: 'admin',
        passwordHash: '946f77f2949ae9abc12c36790495005a625dc11e9bbbf7b14deeb76463bbccb4',
        salt: '9f2c1a7b4e6d8031a5c7e9b2d4f60813',
        nickname: '管理员',
        avatar: '',
        bio: '荔园圈社区管理员，负责内容巡查与秩序维护。',
        tags: ['管理员', '社区守护'],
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
        nickname: '林小满',
        avatar: 'assets/avatars/a01.jpg',
        bio: '新闻传播学院 · 摄影社｜用镜头收集校园的光',
        tags: ['摄影', 'Citywalk', '咖啡'],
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
        nickname: '陈屿',
        avatar: 'assets/avatars/a02.jpg',
        bio: '计算机与软件学院 · 大二｜夜跑 & 数码爱好者',
        tags: ['夜跑', '数码', '摄影'],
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
        nickname: '周予安',
        avatar: 'assets/avatars/a06.jpg',
        bio: '建筑与城市规划学院｜周末都在图书馆和展览馆之间',
        tags: ['书画', '阅读', '展览'],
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
        nickname: '许知夏',
        avatar: 'assets/avatars/a04.jpg',
        bio: '外国语学院｜猫猫教成员，兼职猫奴',
        tags: ['猫猫', '手账', '咖啡'],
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
        nickname: '梁一鸣',
        avatar: 'assets/avatars/a05.jpg',
        bio: '机电与控制工程学院｜桌面整理强迫症',
        tags: ['数码', '自习', '音乐'],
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
        nickname: '苏禾',
        avatar: 'assets/avatars/a07.jpg',
        bio: '人文学院｜慢慢读书，慢慢生活',
        tags: ['阅读', '茶', '手账'],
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
        nickname: '顾北',
        avatar: 'assets/avatars/a03.jpg',
        bio: '管理学院｜周末城市漫游者',
        tags: ['Citywalk', '旅行', '摄影'],
        role: 'student',
        createdAt: ago(24 * 46),
        lastActiveAt: ago(12),
        visitCount: 5,
        banned: null,
        loginFail: { count: 0, lockedUntil: 0 }
      }
    ];

    /* ---------------- 关注关系（互关 7 对） ---------------- */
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

    /* 快捷构造配图（本地种子图，kind = upload） */
    function img(file) {
      return { src: 'assets/seed/' + file + '.jpg', kind: 'upload' };
    }

    /* ---------------- 动态（18 条） ---------------- */
    var posts = [
      {
        id: 'p01',
        authorId: 'u01',
        content: '傍晚从致艺楼出来，抬头撞见一整片橘子味的晚霞。今天的晚风很温柔，适合散步回宿舍。',
        images: [img('s02')],
        coverIndex: 0,
        topics: ['校园晚霞', '随手拍'],
        visibility: 'public',
        createdAt: ago(3),
        updatedAt: ago(3),
        likes: ['u02', 'u03', 'u04', 'u06'],
        favorites: ['u04'],
        reposts: [{ userId: 'u02', createdAt: ago(2.5) }],
        comments: [
          { id: 'c_p01_1', authorId: 'u02', content: '这也太好看了吧，在哪个位置拍的？', image: '', createdAt: ago(2.6) },
          { id: 'c_p01_2', authorId: 'u01', content: '文科楼连廊往西看，六点前到都能蹲到！', image: '', createdAt: ago(2.2) }
        ],
        status: 'normal'
      },
      {
        id: 'p02',
        authorId: 'u03',
        content: '在图书馆四楼靠窗的位置泡了一下午，看完两章书，顺便把下周的读书报告提纲列好了。\n窗边的光刚好落在书页上，安静得只剩翻页声。',
        images: [img('s11'), img('s12')],
        coverIndex: 0,
        topics: ['图书馆', '自习打卡'],
        visibility: 'public',
        createdAt: ago(6),
        updatedAt: ago(6),
        likes: ['u01', 'u04', 'u06', 'u07'],
        favorites: ['u01', 'u06'],
        reposts: [],
        comments: [
          { id: 'c_p02_1', authorId: 'u06', content: '四楼靠窗真的是宝藏位置！', image: '', createdAt: ago(5.4) },
          { id: 'c_p02_2', authorId: 'u04', content: '求问那个茶杯哪里买的～', image: '', createdAt: ago(5.1) }
        ],
        status: 'normal'
      },
      {
        id: 'p03',
        authorId: 'u04',
        content: '图书馆后门那只橘猫今天居然主动蹭我了！圆滚滚一只，蹲在木栅栏旁边晒太阳，心都要化了。🐱 大家路过记得小声一点，别吓到它。',
        images: [img('s09')],
        coverIndex: 0,
        topics: ['校园猫猫', '治愈瞬间'],
        visibility: 'public',
        createdAt: ago(9),
        updatedAt: ago(9),
        likes: ['u01', 'u02', 'u03', 'u05', 'u06'],
        favorites: ['u01', 'u02', 'u06'],
        reposts: [{ userId: 'u06', createdAt: ago(8) }],
        comments: [
          { id: 'c_p03_1', authorId: 'u01', content: '是那只叫“年糕”的橘猫吗！我也喂过它', image: '', createdAt: ago(8.5) },
          { id: 'c_p03_2', authorId: 'u04', content: '对对对就是年糕，最近好像又胖了一圈😂', image: '', createdAt: ago(8.2) },
          { id: 'c_p03_3', authorId: 'u06', content: '明天带根猫条去偶遇', image: '', createdAt: ago(7.8) }
        ],
        status: 'normal'
      },
      {
        id: 'p04',
        authorId: 'u01',
        content: '周末去了趟博物馆，特展里的折扇工艺比想象中精细太多，扇骨上的描金在灯下会发光。看完顺路在附近老街走了走，慢节奏的一天。',
        images: [img('s05')],
        coverIndex: 0,
        topics: ['看展', '周末去哪儿', 'Citywalk'],
        visibility: 'public',
        createdAt: ago(14),
        updatedAt: ago(14),
        likes: ['u03', 'u06', 'u07'],
        favorites: ['u03'],
        reposts: [{ userId: 'u03', createdAt: ago(12) }],
        comments: [
          { id: 'c_p04_1', authorId: 'u03', content: '这个展我也想去！展期到什么时候呀？', image: '', createdAt: ago(13) },
          { id: 'c_p04_2', authorId: 'u01', content: '到月底，工作日人少一些～', image: '', createdAt: ago(12.6) }
        ],
        status: 'normal'
      },
      {
        id: 'p05',
        authorId: 'u05',
        content: '整理了一下书桌，把耳机和常用的小物都归了位。桌面干净之后，连写代码的效率都高了不少。有没有同款桌搭爱好者？',
        images: [img('s14')],
        coverIndex: 0,
        topics: ['数码好物', '桌面分享'],
        visibility: 'public',
        createdAt: ago(20),
        updatedAt: ago(20),
        likes: ['u02', 'u03', 'u07'],
        favorites: ['u02'],
        reposts: [],
        comments: [
          { id: 'c_p05_1', authorId: 'u02', content: '同款耳机！降噪真的很顶', image: '', createdAt: ago(19) },
          { id: 'c_p05_2', authorId: 'u05', content: '握手🤝', image: '', createdAt: ago(18.5) }
        ],
        status: 'normal'
      },
      {
        id: 'p06',
        authorId: 'u04',
        content: '下课后带着帆布包和一杯拿铁去图书馆，准备把借了两周的散文集还掉。结果又借了三本回来……咖啡店门口的光很好看，顺手拍了一张。',
        images: [img('s17')],
        coverIndex: 0,
        topics: ['咖啡', '阅读', '校园日常'],
        visibility: 'public',
        createdAt: ago(26),
        updatedAt: ago(26),
        likes: ['u01', 'u06'],
        favorites: ['u06'],
        reposts: [],
        comments: [
          { id: 'c_p06_1', authorId: 'u06', content: '“又借了三本回来”太真实了', image: '', createdAt: ago(25) }
        ],
        status: 'normal'
      },
      {
        id: 'p07',
        authorId: 'u03',
        content: '读书笔记｜《置身事内》第三章\n\n“理解了地方政府的行为逻辑，很多新闻就读得懂了。”\n\n今天最大的收获是：先问事实，再做判断。把复杂的事情讲简单，是一种很难得的能力。\n\n—— 来自图书馆四楼靠窗座位的下午',
        images: [],
        coverIndex: 0,
        topics: ['读书笔记', '手写'],
        visibility: 'public',
        createdAt: ago(30),
        updatedAt: ago(30),
        likes: ['u01', 'u02', 'u06', 'u07'],
        favorites: ['u01', 'u06', 'u07'],
        reposts: [{ userId: 'u06', createdAt: ago(28) }],
        comments: [
          { id: 'c_p07_1', authorId: 'u06', content: '这段摘抄好喜欢，已抄进我的手账', image: '', createdAt: ago(29) },
          { id: 'c_p07_2', authorId: 'u01', content: '四楼靠窗座位快成你工位了哈哈', image: '', createdAt: ago(27) }
        ],
        status: 'normal'
      },
      {
        id: 'p08',
        authorId: 'u02',
        content: '宿舍投影仪终于派上用场了！晚上和室友一起重温了一部老电影，把白墙当幕布，关灯之后的氛围感拉满。就是画质有点糊，胜在开心。',
        images: [img('s16')],
        coverIndex: 0,
        topics: ['宿舍日常', '电影'],
        visibility: 'public',
        createdAt: ago(38),
        updatedAt: ago(38),
        likes: ['u04', 'u05', 'u07'],
        favorites: ['u05'],
        reposts: [],
        comments: [
          { id: 'c_p08_1', authorId: 'u05', content: '这也太会享受了吧，投影仪是哪款？', image: '', createdAt: ago(36) },
          { id: 'c_p08_2', authorId: 'u02', content: '入门款，主要是图个乐～', image: '', createdAt: ago(35) }
        ],
        status: 'normal'
      },
      {
        id: 'p09',
        authorId: 'u01',
        content: '沿着深南大道一路向西，再拐进老城区，高楼的玻璃幕墙和旧屋檐出现在同一张画面里。这座城市总能把新和旧揉在一起。',
        images: [img('s01'), img('s08')],
        coverIndex: 0,
        topics: ['Citywalk', '城市摄影'],
        visibility: 'public',
        createdAt: ago(46),
        updatedAt: ago(46),
        likes: ['u02', 'u03', 'u06', 'u07'],
        favorites: ['u02', 'u07'],
        reposts: [{ userId: 'u07', createdAt: ago(40) }],
        comments: [
          { id: 'c_p09_1', authorId: 'u07', content: '路线发我一份！周末照着走', image: '', createdAt: ago(44) },
          { id: 'c_p09_2', authorId: 'u01', content: '回头整理成手账发出来～', image: '', createdAt: ago(42) }
        ],
        status: 'normal'
      },
      {
        id: 'p10',
        authorId: 'u01',
        content: '园林里的月洞门像天然的取景框，走进去之前先探一探头。白墙、青砖、竹影，怎么拍都像一幅画。',
        images: [img('s07')],
        coverIndex: 0,
        topics: ['园林', '摄影'],
        visibility: 'public',
        createdAt: ago(54),
        updatedAt: ago(54),
        likes: ['u03', 'u04'],
        favorites: ['u03'],
        reposts: [],
        comments: [
          { id: 'c_p10_1', authorId: 'u03', content: '构图太稳了，求同款机位', image: '', createdAt: ago(50) }
        ],
        status: 'normal'
      },
      {
        id: 'p11',
        authorId: 'u02',
        content: '给室友在校园里拍的一组夜景人像，路灯当主光，手机随手修了修。大家觉得哪张当头像合适？',
        images: [img('s13')],
        coverIndex: 0,
        topics: ['校园人像', '夜景'],
        visibility: 'public',
        createdAt: ago(60),
        updatedAt: ago(60),
        likes: ['u01', 'u04'],
        favorites: ['u01'],
        reposts: [],
        comments: [
          { id: 'c_p11_1', authorId: 'u01', content: '光影很温柔！逆光轮廓再压一点就更好了', image: '', createdAt: ago(58) },
          { id: 'c_p11_2', authorId: 'u04', content: '室友帅的～', image: '', createdAt: ago(57) }
        ],
        status: 'normal'
      },
      {
        id: 'p12',
        authorId: 'u04',
        content: '手账翻页 ｜ 这周的小确幸：\n① 年糕让我摸了摸头\n② 图书馆借到了想看的书\n③ 下课路上喝到一杯热可可\n\n周末准备整理一下这周的照片，贴进手账里。✨',
        images: [img('s15')],
        coverIndex: 0,
        topics: ['手账', '校园日常'],
        visibility: 'friends',
        createdAt: ago(72),
        updatedAt: ago(72),
        likes: ['u01', 'u06'],
        favorites: [],
        reposts: [],
        comments: [
          { id: 'c_p12_1', authorId: 'u01', content: '年糕排第一哈哈哈，我也想去摸', image: '', createdAt: ago(70) },
          { id: 'c_p12_2', authorId: 'u06', content: '热可可配下雨天最棒了', image: '', createdAt: ago(66) }
        ],
        status: 'normal'
      },
      {
        id: 'p13',
        authorId: 'u06',
        content: '周末和社团的朋友去了一趟水乡古镇，河道两边都是白墙黑瓦，摇橹船慢慢划过水面。在河边茶馆坐了一下午，什么也没干，就发呆。',
        images: [img('s03'), img('s04'), img('s10')],
        coverIndex: 0,
        topics: ['Citywalk', '水乡古镇', '周末去哪儿'],
        visibility: 'public',
        createdAt: ago(80),
        updatedAt: ago(80),
        likes: ['u01', 'u03', 'u07'],
        favorites: ['u07'],
        reposts: [{ userId: 'u07', createdAt: ago(78) }],
        comments: [
          { id: 'c_p13_1', authorId: 'u07', content: '这组颜色好治愈，像明信片', image: '', createdAt: ago(76) },
          { id: 'c_p13_2', authorId: 'u01', content: '下次带我一个！', image: '', createdAt: ago(75) }
        ],
        status: 'normal'
      },
      {
        id: 'p14',
        authorId: 'u07',
        content: '把相册按“城市漫游”重新整理了一遍，发现这一年在深圳走了好多没去过的地方。整理照片的时候，好像又重新走了一遍那些路。',
        images: [],
        coverIndex: 0,
        topics: ['相册整理', '记录生活'],
        visibility: 'public',
        createdAt: ago(96),
        updatedAt: ago(96),
        likes: ['u01', 'u02'],
        favorites: ['u01'],
        reposts: [],
        comments: [
          { id: 'c_p14_1', authorId: 'u01', content: '整理相册真的会上瘾', image: '', createdAt: ago(94) }
        ],
        status: 'normal'
      },
      {
        id: 'p15',
        authorId: 'u05',
        content: '今天中午下课，教学楼之间的天空蓝得不像话，云像被画笔随手抹了一下。好天气值得被记录。',
        images: [img('s06')],
        coverIndex: 0,
        topics: ['校园随手拍', '好天气'],
        visibility: 'public',
        createdAt: ago(110),
        updatedAt: ago(110),
        likes: ['u01', 'u02', 'u03', 'u04', 'u06'],
        favorites: ['u01', 'u03'],
        reposts: [{ userId: 'u01', createdAt: ago(108) }],
        comments: [
          { id: 'c_p15_1', authorId: 'u04', content: '好天气，适合翘课晒太阳（不是）', image: '', createdAt: ago(109) },
          { id: 'c_p15_2', authorId: 'u02', content: '已设为壁纸', image: '', createdAt: ago(107) }
        ],
        status: 'normal'
      },
      {
        id: 'p16',
        authorId: 'u03',
        content: '晚上从自习室回来，校园里的路灯一盏一盏亮着，影子被拉得很长。想起一句话：慢慢来，比较快。',
        images: [],
        coverIndex: 0,
        topics: ['夜晚', '自习'],
        visibility: 'public',
        createdAt: ago(134),
        updatedAt: ago(134),
        likes: ['u01', 'u06', 'u07'],
        favorites: ['u06'],
        reposts: [],
        comments: [
          { id: 'c_p16_1', authorId: 'u01', content: '文案好温柔', image: '', createdAt: ago(132) }
        ],
        status: 'normal'
      },
      {
        id: 'p17',
        authorId: 'u02',
        content: '去年秋天去古城墙拍的照片，风很大，城墙上的砖被夕阳染成暖黄色。存一下这张照片，等明年再去一次。',
        images: [img('s08')],
        coverIndex: 0,
        topics: ['旅行', '古城墙'],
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
        content: '开学第一天，从教学楼走廊拍到的天空。新的学期，希望自己少一点焦虑，多一点行动。',
        images: [img('s02')],
        coverIndex: 0,
        topics: ['开学季', '校园日常'],
        visibility: 'public',
        createdAt: ago(24 * 14),
        updatedAt: ago(24 * 14),
        likes: ['u02', 'u03', 'u04', 'u05', 'u06', 'u07'],
        favorites: ['u06', 'u07'],
        reposts: [{ userId: 'u03', createdAt: ago(24 * 13) }],
        comments: [
          { id: 'c_p18_1', authorId: 'u02', content: '新学期一起加油💪', image: '', createdAt: ago(24 * 13.5) },
          { id: 'c_p18_2', authorId: 'u06', content: '这句“少一点焦虑，多一点行动”送给新学期的我', image: '', createdAt: ago(24 * 13) }
        ],
        status: 'normal'
      }
    ];

    return {
      users: users,
      follows: follows,
      posts: posts,
      meta: { version: 1, seededAt: now }
    };
  }

  window.SY.createSeed = createSeed;
})();