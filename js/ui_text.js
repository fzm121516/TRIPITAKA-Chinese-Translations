// Texts of the page's own interface (menu tiles, saves, settings, hints, tutorial) in the three languages.
// UiText.t(key, ...args) follows Lang.current; %1, %2 are replaced by the arguments.
// UiText.apply(root) fills [data-t] (text), [data-t-title] (tooltip) and [data-t-label] (aria-label).
'use strict';

const UI_TEXT = {
  // menu tiles
  'bar.menu':       { ru: 'Меню', en: 'Menu', zh: '菜单', ja: 'メニュー' },
  'tile.save':      { ru: 'Сохранить', en: 'Save', zh: '存档', ja: 'セーブ' },
  'tile.save.tip':  { ru: 'Сохранить игру (F5: быстрое сохранение)', en: 'Save the game (F5: quick save)', zh: '保存游戏（F5 快速存档）', ja: 'ゲームを保存（F5でクイックセーブ）' },
  'tile.load':      { ru: 'Загрузить', en: 'Load', zh: '读档', ja: 'ロード' },
  'tile.load.tip':  { ru: 'Загрузить игру (F9: быстрая загрузка)', en: 'Load a game (F9: quick load)', zh: '读取游戏（F9 快速读档）', ja: 'ゲームを読み込む（F9でクイックロード）' },
  'tile.home':      { ru: 'Главное меню', en: 'Main menu', zh: '返回标题', ja: 'タイトルへ戻る' },
  'tile.home.tip':  { ru: 'Выйти в главное меню игры', en: 'Back to the game\'s main menu', zh: '返回标题菜单', ja: 'タイトルメニューに戻る' },
  'tile.set':       { ru: 'Настройки', en: 'Settings', zh: '设置', ja: '設定' },
  'tile.set.tip':   { ru: 'Язык, звук, субтитры, обучение, главное меню', en: 'Language, sound, subtitles, tutorial, main menu', zh: '语言、音量、字幕、教程和主菜单', ja: '言語・音量・字幕・チュートリアル・メインメニュー' },
  'tile.hint':      { ru: 'Подсказка', en: 'Hint', zh: '提示', ja: 'ヒント' },
  'tile.hint.tip':  { ru: 'Показать, куда можно нажать (Tab)', en: 'Show what you can click (Tab)', zh: '显示可点击的位置（Tab）', ja: 'クリックできる所を表示（Tab）' },
  'tile.map':       { ru: 'Карта', en: 'Map', zh: '地图', ja: '地図' },
  'tile.map.tip':   { ru: 'Карта пути Сюаньцзана', en: 'Map of Xuanzang\'s journey', zh: '玄奘西行路线图', ja: '玄奘の旅の地図' },
  'tile.map.off':   { ru: 'Карта откроется, когда игра ждёт вашего хода', en: 'The map opens when the game waits for you', zh: '在可以自由操作时打开地图', ja: '操作できる場面で地図を開けます' },
  'tile.fs':        { ru: 'Экран', en: 'Fullscreen', zh: '全屏', ja: '全画面' },
  'tile.fs.out':    { ru: 'Окно', en: 'Window', zh: '退出全屏', ja: '戻す' },
  'tile.fs.tip':    { ru: 'Во весь экран и обратно', en: 'Fullscreen on and off', zh: '切换全屏', ja: '全画面表示の切り替え' },
  'tile.lang':      { ru: 'Язык', en: 'Language', zh: '语言', ja: '言語' },
  'tile.lang.tip':  { ru: 'Язык текстов игры', en: 'Language of the game texts', zh: '游戏文字语言', ja: 'ゲームの文字の言語' },
  'skip.opening':   { ru: 'Пропустить вступление', en: 'Skip the opening', zh: '跳过片头', ja: 'オープニングをとばす' },
  'tile.fold':      { ru: 'Свернуть', en: 'Fold', zh: '收起', ja: 'たたむ' },
  'tile.fold.tip':  { ru: 'Убрать плитки: картинка станет больше (вернуть: кнопка «Меню»)', en: 'Hide the tiles for a bigger picture (the Menu button brings them back)', zh: '隐藏工具栏以放大画面，点击“菜单”恢复', ja: 'タイルを隠して画面を大きく（「メニュー」で戻す）' },
  'rot.hint':       { ru: 'Поверните телефон: картинка станет больше', en: 'Turn the phone sideways for a bigger picture', zh: '横握手机可放大画面', ja: 'スマートフォンを横にすると画面が大きくなります' },
  'rot.fs':         { ru: 'Во весь экран', en: 'Full screen', zh: '全屏', ja: '全画面' },
  'skip.line':      { ru: 'Пропустить реплику (пробел)', en: 'Skip the line (Space)', zh: '跳过台词（空格）', ja: 'セリフをとばす（スペース）' },

  // common
  'ok':             { ru: 'OK', en: 'OK', zh: '确定', ja: 'OK' },
  'cancel':         { ru: 'Отмена', en: 'Cancel', zh: '取消', ja: 'キャンセル' },
  'close':          { ru: 'Закрыть (Esc)', en: 'Close (Esc)', zh: '关闭（Esc）', ja: '閉じる (Esc)' },
  'yes':            { ru: 'Да', en: 'Yes', zh: '是', ja: 'はい' },
  'no':             { ru: 'Нет', en: 'No', zh: '否', ja: 'いいえ' },
  'confirm.home':   { ru: 'Выйти в главное меню? Путь после последнего сохранения не сохранится.', en: 'Go back to the main menu? What you did since the last save will be lost.', zh: '返回主菜单吗？上次保存后的进度将丢失。', ja: 'メインメニューに戻りますか？最後のセーブ以降の進行は失われます。' },
  'confirm.load':   { ru: 'Загрузить «%1»? Путь после последнего сохранения не сохранится.', en: 'Load "%1"? What you did since the last save will be lost.', zh: '读取“%1”吗？上次保存后的进度将丢失。', ja: '「%1」を読み込みますか？最後のセーブ以降の進行は失われます。' },

  // saves
  'saves.save':     { ru: 'Сохранить игру', en: 'Save the game', zh: '保存游戏', ja: 'ゲームを保存' },
  'saves.load':     { ru: 'Загрузить игру', en: 'Load a game', zh: '读取游戏', ja: 'ゲームを読み込む' },
  'saves.slots':    { ru: 'Ячейки', en: 'Slots', zh: '存档位', ja: 'スロット' },
  'saves.autos':    { ru: 'Сами сохраняются', en: 'Saved by themselves', zh: '自动存档', ja: '自動で保存' },
  'saves.other':    { ru: 'Сохранения из меню игры', en: 'Saves made in the game\'s own menu', zh: '游戏内菜单存档', ja: 'ゲーム内メニューのセーブ' },
  'saves.slot':     { ru: 'Ячейка %1', en: 'Slot %1', zh: '存档 %1', ja: 'スロット %1' },
  'saves.auto':     { ru: 'Новое место', en: 'New place', zh: '当前地点', ja: '新しい場所' },
  'saves.auto2':    { ru: 'Место до него', en: 'The place before', zh: '上一地点', ja: 'ひとつ前の場所' },
  'saves.quick':    { ru: 'Быстрое (F5 / F9)', en: 'Quick (F5 / F9)', zh: '快速存档（F5 / F9）', ja: 'クイック（F5 / F9）' },
  'saves.empty':    { ru: 'пусто', en: 'empty', zh: '空', ja: '空き' },
  'saves.prologue': { ru: 'Пролог', en: 'Prologue', zh: '序章', ja: 'プロローグ' },
  'saves.zine':     { ru: 'Журнал', en: 'Magazine', zh: '杂志', ja: '雑誌' },
  'saves.today':    { ru: 'сегодня', en: 'today', zh: '今天', ja: '今日' },
  'saves.yesterday':{ ru: 'вчера', en: 'yesterday', zh: '昨天', ja: '昨日' },
  'saves.old':      { ru: 'без даты', en: 'no date', zh: '无日期', ja: '日付なし' },
  'saves.do.save':  { ru: 'Сохранить сюда', en: 'Save here', zh: '保存到这里', ja: 'ここに保存' },
  'saves.do.over':  { ru: 'Записать поверх', en: 'Save over it', zh: '覆盖存档', ja: '上書き保存' },
  'saves.do.load':  { ru: 'Загрузить', en: 'Load', zh: '读取', ja: '読み込む' },
  'saves.do.del':   { ru: 'Удалить', en: 'Delete', zh: '删除', ja: '削除' },
  'saves.do.del2':  { ru: 'Точно удалить?', en: 'Really delete?', zh: '确定删除吗？', ja: '本当に削除？' },
  'saves.do.export':{ ru: 'Скачать файл', en: 'Download the file', zh: '下载存档', ja: 'ファイルに保存' },
  'saves.do.import':{ ru: 'Открыть файл с диска…', en: 'Open a file from disk…', zh: '打开本地文件…', ja: 'ディスクから開く…' },
  'saves.pick':     { ru: 'Выберите ячейку', en: 'Pick a slot', zh: '请选择存档位', ja: 'スロットを選んでください' },
  'saves.keys':     { ru: 'F5 быстрое сохранение, F9 быстрая загрузка', en: 'F5 quick save, F9 quick load', zh: 'F5 快速存档，F9 快速读档', ja: 'F5 クイックセーブ、F9 クイックロード' },
  'saves.cutscene': { ru: 'Сейчас идёт сцена: сохранится место перед ней, оттуда она начнётся заново.', en: 'A scene is playing: the place before it is saved, and the scene starts again from there.', zh: '当前剧情尚未结束。将保存剧情开始前的位置，读档后会重新播放这段剧情。', ja: '場面の途中です。その前の場所が保存され、そこから場面がもう一度始まります。' },
  'saves.nothing':  { ru: 'Сохранять пока нечего: путь ещё не начался.', en: 'Nothing to save yet: the journey has not started.', zh: '目前还不能存档。', ja: 'まだ保存できるものがありません。' },
  'saves.saved':    { ru: 'Сохранено: %1', en: 'Saved: %1', zh: '已保存至 %1', ja: '保存しました：%1' },
  'saves.loaded':   { ru: 'Загружено: %1', en: 'Loaded: %1', zh: '已读取 %1', ja: '読み込みました：%1' },
  'saves.noquick':  { ru: 'Быстрого сохранения ещё нет (F5)', en: 'No quick save yet (F5)', zh: '没有快速存档，请先按 F5 保存', ja: 'クイックセーブがありません（F5）' },
  'saves.bad':      { ru: 'Это не сохранение TRIPITAKA.', en: 'This is not a TRIPITAKA save.', zh: '这不是《玄奘》的存档文件。', ja: 'Tripitakaのファイルではありません。' },
  'saves.full':     { ru: 'Не удалось записать: в браузере кончилось место для сохранений.', en: 'Could not save: the browser has no room left for saves.', zh: '浏览器存储空间已满，无法保存。', ja: '保存できません：ブラウザの保存領域がいっぱいです。' },
  'saves.imported': { ru: 'Файл открыт и записан в ячейку %1.', en: 'The file was opened and put into slot %1.', zh: '文件已导入存档位 %1。', ja: 'ファイルをスロット %1 に入れました。' },
  'saves.failed':   { ru: 'Не удалось загрузить: %1', en: 'Could not load: %1', zh: '读取失败，%1', ja: '読み込めませんでした：%1' },

  // settings
  'set.off':        { ru: 'Выкл.', en: 'Off', zh: '关闭', ja: 'オフ' },
  'start.play':     { ru: 'Начать', en: 'Start', zh: '开始游戏', ja: 'はじめから' },
  'start.continue': { ru: 'Продолжить', en: 'Continue', zh: '继续游戏', ja: 'つづきから' },
  'start.dict':     { ru: 'Словарь', en: 'Dictionary', zh: '辞典', ja: '辞典' },
  'start.sub':      { ru: 'Паломничество Трипитаки', en: 'The Pilgrimage of Tripitaka', zh: '玄奘三藏求法之旅', ja: '玄奘三蔵求法の旅' },
  'set.title':      { ru: 'Настройки', en: 'Settings', zh: '设置', ja: '設定' },
  'set.game':       { ru: 'Игра', en: 'Game', zh: '游戏', ja: 'ゲーム' },
  'set.lang':       { ru: 'Язык', en: 'Language', zh: '语言', ja: '言語' },
  'set.sound':      { ru: 'Звук', en: 'Sound', zh: '音量', ja: '音量' },
  'set.vol.all':    { ru: 'Общая громкость', en: 'Overall volume', zh: '总音量', ja: '全体の音量' },
  'set.vol.game':   { ru: 'Громкость игры', en: 'Game volume', zh: '游戏音量', ja: 'ゲームの音量' },
  'set.vol.game.d': { ru: 'Ступени от 0 до 7, как в окне Set игры. На нуле реплики идут по субтитрам.', en: 'Steps 0 to 7, as in the game\'s Set window. At 0 the lines follow the subtitles.', zh: '与游戏内设置相同，范围为 0～7。设为 0 时以字幕推进剧情。', ja: 'ゲームのSet画面と同じ0〜7。0では字幕で進みます。' },
  'set.muted':      { ru: 'Звук выключен адресом страницы (?mute)', en: 'Sound is off by the page address (?mute)', zh: '网址中含有 ?mute，声音已关闭', ja: 'アドレスの ?mute で消音中' },
  'set.subs':       { ru: 'Субтитры', en: 'Subtitles', zh: '字幕', ja: '字幕' },
  'set.subs.d':     { ru: 'Текст реплик внизу картинки', en: 'The lines as text under the picture', zh: '在画面下方显示台词', ja: '画面下にセリフを表示' },
  'set.pic':        { ru: 'Картинка', en: 'Picture', zh: '画质', ja: '画質' },
  'set.pic.smooth': { ru: 'Мягкая', en: 'Smooth', zh: '平滑', ja: 'なめらか' },
  'set.pic.sharp':  { ru: 'Чёткая', en: 'Sharp', zh: '锐利', ja: 'くっきり' },
  'set.autoskip':   { ru: 'Пропускать заставку', en: 'Skip the intro', zh: '跳过片头', ja: 'オープニングを省略' },
  'set.autoplay':   { ru: 'Диалоги идут сами', en: 'Dialogue plays on', zh: '自动推进对话', ja: '会話を自動で進める' },
  'set.autoplay.d': { ru: 'Когда реплика кончилась, игра сама щёлкает по собеседнику', en: 'When a line has ended, the game clicks the speaker for you', zh: '台词结束后自动点击对话对象', ja: 'セリフが終わると自動で相手をクリックします' },
  'set.autoskip.d': { ru: 'Без титров при запуске и без вступления в новой игре', en: 'No title screens at start, no opening in a new game', zh: '启动时跳过标题和序章', ja: '起動時のタイトルと導入をとばす' },
  'set.hints':      { ru: 'Подсказки', en: 'Hints', zh: '提示', ja: 'ヒント' },
  'set.marks':      { ru: 'Метки на людях и вещах', en: 'Marks on people and things', zh: '标记人物和物品', ja: '人や物に印' },
  'set.marks.d':    { ru: 'Маленькие точки на том, что можно щёлкнуть. Tab или долгое касание показывает всё вместе с выходами.', en: 'Small dots on what you can click. Tab or a long press shows everything, exits too.', zh: '用小圆点标记可以点击的目标。按 Tab 或长按画面可显示全部目标和出口。', ja: 'クリックできる物に小さな点。Tabか長押しで出口も含めて全部表示。' },
  'set.tutorial':   { ru: 'Обучение в новой игре', en: 'Tutorial in a new game', zh: '新游戏教程', ja: '新しいゲームでチュートリアル' },
  'set.tutorial.d': { ru: 'Спросить перед началом пути', en: 'Ask before the journey starts', zh: '启程前询问是否查看教程', ja: '旅の始まる前に聞く' },
  'set.tutorial.open': { ru: 'Обучение', en: 'Tutorial', zh: '操作教程', ja: 'チュートリアル' },
  'set.autosave':   { ru: 'Автосохранение', en: 'Autosave', zh: '自动存档', ja: 'オートセーブ' },
  'set.autosave.d': { ru: 'Игра сама сохраняется в каждом новом месте', en: 'The game saves itself in every new place', zh: '到达新地点时自动保存', ja: '新しい場所ごとに自動保存' },
  'set.fs':         { ru: 'Во весь экран', en: 'Full screen', zh: '全屏', ja: '全画面' },

  // hints
  'hint.legend':    { ru: '➜ выход   ◉ можно щёлкнуть   ? слово для словаря', en: '➜ way out   ◉ clickable   ? word for the dictionary', zh: '➜ 出口　◉ 可点击　? 辞典词条', ja: '➜ 出口　◉ クリックできる　? 辞典の言葉' },
  'hint.none':      { ru: 'Здесь сейчас нечего нажимать: подождите или нажмите пробел', en: 'Nothing to click here now: wait or press Space', zh: '当前没有可点击的目标，请稍候或按空格键', ja: '今はクリックする所がありません。待つかスペースを押してください' },
  'hint.any':       { ru: 'Щёлкните в любом месте картинки', en: 'Click anywhere on the picture', zh: '点击画面任意位置', ja: '画面のどこかをクリック' },
  'hint.menu':      { ru: 'меню игры: наведите сюда', en: 'game menu: point here', zh: '游戏菜单', ja: 'ゲームのメニュー' },
  'hint.f':         { ru: 'вперёд', en: 'forward', zh: '前进', ja: '前へ' },
  'hint.b':         { ru: 'назад', en: 'back', zh: '后退', ja: '後ろへ' },
  'hint.l':         { ru: 'налево', en: 'left', zh: '向左', ja: '左へ' },
  'hint.r':         { ru: 'направо', en: 'right', zh: '向右', ja: '右へ' },

  // tutorial
  'tut.ask.t':      { ru: 'Показать короткое обучение?', en: 'Show a short tutorial?', zh: '要看看操作教程吗？', ja: '短いチュートリアルを見ますか？' },
  'tut.ask.d':      { ru: 'Пять экранов: как ходить, с кем говорить, где меню игры и как сохраняться. Его можно открыть потом в настройках.', en: 'Five screens: how to walk, whom to talk to, where the game\'s menu is and how to save. You can open it later in the settings.', zh: '五页教程介绍移动、交谈、菜单和存档。之后也可以从设置中打开。', ja: '5画面：歩き方、話しかけ方、ゲームのメニュー、セーブ。あとで設定から開けます。' },
  'tut.ask.yes':    { ru: 'Показать', en: 'Show it', zh: '查看教程', ja: '見る' },
  'tut.ask.no':     { ru: 'Сразу играть', en: 'Just play', zh: '直接开始', ja: 'すぐ遊ぶ' },
  'tut.ask.never':  { ru: 'Больше не спрашивать', en: 'Don\'t ask again', zh: '下次不再询问', ja: '次から聞かない' },
  'tut.next':       { ru: 'Дальше', en: 'Next', zh: '下一页', ja: '次へ' },
  'tut.prev':       { ru: 'Назад', en: 'Back', zh: '上一页', ja: '戻る' },
  'tut.done':       { ru: 'Играть', en: 'Play', zh: '启程', ja: 'はじめる' },
  'tut.1.t':        { ru: 'Как ходить', en: 'How to walk', zh: '如何移动', ja: '歩き方' },
  'tut.1.d':        { ru: 'Ведите мышь по картинке. Где курсор становится стрелкой, туда можно пойти: вперёд, назад, налево или направо. Щёлкните, и Сюаньцзан пойдёт.', en: 'Move the mouse over the picture. Where the pointer turns into an arrow you can go: forward, back, left or right. Click and Xuanzang walks there.', zh: '在画面上移动鼠标。光标变成箭头时，点击即可让玄奘朝该方向行走。', ja: '画面の上でマウスを動かしてください。カーソルが矢印になる所へ進めます。クリックすると玄奘が歩きます。' },
  'tut.2.t':        { ru: 'Люди и вещи', en: 'People and things', zh: '人物与物品', ja: '人と物' },
  'tut.2.d':        { ru: 'Щёлкните по человеку, чтобы поговорить, и по вещи, чтобы её рассмотреть. Курсор над ними не меняется, поэтому есть подсказка: Tab, плитка «Подсказка» или долгое касание обводят всё, что можно нажать.', en: 'Click a person to talk and a thing to look at it. The pointer does not change over them, so there is a hint: Tab, the Hint tile or a long press outlines everything you can click.', zh: '点击人物交谈，点击物品调查。光标不会随之变化。按 Tab、点击“提示”或长按画面，即可查看互动目标。', ja: '人をクリックすると話し、物をクリックすると調べます。カーソルは変わらないので、Tab、「ヒント」、長押しでクリックできる所を表示できます。' },
  'tut.3.t':        { ru: 'Меню игры сверху', en: 'The game\'s menu at the top', zh: '顶部菜单', ja: '上のメニュー' },
  'tut.3.d':        { ru: 'Наведите мышь на верхнюю полосу картинки (на телефоне коснитесь её): появится меню игры. Set: громкость, субтитры, сохранение. Info: карта, словарь, поиск. Журнал ZINE, режим «?» (слова, о которых есть статья в словаре) и маршрут.', en: 'Point at the strip at the top of the picture (on a phone, tap it) and the game\'s menu appears. Set: volume, subtitles, saving. Info: map, dictionary, search. The ZINE magazine, the "?" mode (words with a dictionary article) and the route.', zh: '将鼠标移到画面顶端或在手机上轻触顶部，即可打开菜单。Set 可调节音量、字幕和存档，Info 可查看地图、辞典和搜索。还可阅读 ZINE 杂志、用“?”查词或查看行程。', ja: '画面の上の帯にマウスを乗せると（スマートフォンではタップ）、ゲームのメニューが出ます。Set：音量・字幕・保存。Info：地図・辞典・検索。雑誌ZINE、「?」モード、行程。' },
  'tut.4.t':        { ru: 'Реплики и ролики', en: 'Lines and scenes', zh: '台词与剧情', ja: 'セリフと場面' },
  'tut.4.d':        { ru: 'Пробел или кнопка ⏭ пропускают реплику, Esc пропускает вступление. Субтитры и громкость меняются в настройках.', en: 'Space or the ⏭ button skips a line, Esc skips the opening. Subtitles and volume are in the settings.', zh: '按空格键或点击 ⏭ 跳过台词，按 Esc 跳过片头。字幕和音量可在设置中调整。', ja: 'スペースか⏭でセリフをとばし、Escでオープニングをとばします。字幕と音量は設定で変えられます。' },
  'tut.5.t':        { ru: 'Сохранения', en: 'Saving', zh: '存档', ja: 'セーブ' },
  'tut.5.d':        { ru: 'Игра сама сохраняется в каждом новом месте. Своё сохранение: плитка «Сохранить» (20 ячеек) или F5, загрузка: F9. Файл сохранения можно скачать и открыть на другом устройстве.', en: 'The game saves by itself in every new place. Your own save: the Save tile (20 slots) or F5, load with F9. A save can be downloaded as a file and opened on another device.', zh: '到达新地点时游戏会自动保存。点击“存档”可选用 20 个存档位，也可按 F5 快速保存、F9 快速读取。下载存档后可以在其他设备上读取。', ja: '新しい場所ごとに自動で保存します。自分で保存：「セーブ」（20スロット）かF5、ロードはF9。ファイルとして保存し、別の機器で開けます。' },
};

const UiText = {
  t(key, ...args) {
    const e = UI_TEXT[key];
    let s = e ? (e[Lang.current] || e.ru) : key;
    args.forEach((a, i) => { s = s.split('%' + (i + 1)).join(String(a)); });
    return s;
  },
  apply(root) {
    const r = root || document;
    for (const el of r.querySelectorAll('[data-t]')) el.textContent = this.t(el.dataset.t);
    for (const el of r.querySelectorAll('[data-t-title]')) el.title = this.t(el.dataset.tTitle);
    for (const el of r.querySelectorAll('[data-t-label]')) el.setAttribute('aria-label', this.t(el.dataset.tLabel));
  },
};
