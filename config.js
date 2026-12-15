/**
 * Конфігурація та початкові довідникові дані
 * Робочий планер Одеського відділу надання безоплатної правничої допомоги
 */
(function (global) {
  'use strict';

  var DEFAULT_API_URL = (function () {
    if (!global.location) return '';
    var proto = global.location.protocol;
    var host = (global.location.hostname || '').toLowerCase();
    if (proto === 'file:' || host === 'localhost' || host === '127.0.0.1' || /\.github\.io$/i.test(host)) {
      return '';
    }
    return '/api';
  })();

  var APP_CONFIG = {
    // URL бекенду: через Cloudflare Worker за замовчуванням '/api' (Google Apps Script URL приховано в секретах Worker).
    // Для локальної розробки або GitHub Pages без Worker можна вказати URL у Налаштуваннях або працювати на localStorage.
    API_URL: DEFAULT_API_URL,
    APP_NAME: 'Робочий планер Одеського відділу БПД',
    DEPARTMENT_TITLE: 'Одеський відділ надання безоплатної правничої допомоги',
    DEPARTMENT_FULL_TITLE: 'Одеський відділ надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги',
    DEPARTMENT_ADDRESS: 'м. Одеса, вул. Павла Зеленого (колишня Коблевська), 40',
    DEPARTMENT_PHONE: '(048) 726-14-45',
    HOTLINE: '0 800 213 103',
    DEFAULT_PIN: '1111',
    STORAGE_KEYS: {
      db: 'bpd_db_cache_v1',
      session: 'bpd_session_v1',
      pins: 'bpd_pins_v1',
      theme: 'bpd_theme_v1',
      apiUrl: 'bpd_api_url_v1',
      sidebar: 'bpd_sidebar_collapsed_v1'
    },
    ASSETS: {
      logoMainColorSvg: './brnadbook-bpd/main_logo/svg/color.svg',
      logoMainWhiteSvg: './brnadbook-bpd/main_logo/svg/white.svg',
      logoMainColorPng: './brnadbook-bpd/main_logo/png/color.png',
      logoWideColorSvg: './brnadbook-bpd/additional_logo/1/svg/color.svg',
      logoWideWhiteSvg: './brnadbook-bpd/additional_logo/1/svg/white.svg',
      patternVerdantSvg: './brnadbook-bpd/pattern/svg/4.svg',
      patternDuskSvg: './brnadbook-bpd/pattern/svg/3.svg'
    },
    TIME_SLOTS: {
      morning: ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30', '13:00', '13:30'],
      afternoon: ['14:00', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00', '17:30']
    },
    WORK_TIME_OPTIONS: [
      '09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30',
      '13:00', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30',
      '17:00', '17:30', '18:00'
    ],
    APPOINTMENT_DURATIONS: [
      { value: 30, label: '30 хв' },
      { value: 60, label: '1 год (60 хв)' },
      { value: 90, label: '1 год 30 хв (90 хв)' },
      { value: 120, label: '2 год (120 хв)' }
    ],
    AVAILABILITY_STATUSES: [
      'На робочому місці',
      'Чергування 0 800',
      'Виїзний прийом',
      'Правопросвітництво',
      'Навчання',
      'Відпустка',
      'Лікарняний',
      'Відрядження'
    ],
    TIMED_AVAILABILITY_STATUSES: [
      'Чергування 0 800',
      'Виїзний прийом',
      'Правопросвітництво',
      'Навчання'
    ],
    BLOCKING_AVAILABILITY_STATUSES: [
      'Відпустка',
      'Лікарняний',
      'Відрядження',
      'Виїзний прийом',
      'Правопросвітництво',
      'Навчання'
    ],
    TASK_PRIORITIES: ['Звичайний', 'Важливий', 'Терміновий'],
    TASK_STATUSES: ['Нове', 'В роботі', 'На перевірці', 'Виконано', 'Прострочено'],
    DIRECTIVE_INITIATORS: ['Начальник Південного управління', 'Начальник Одеського відділу'],
    DIRECTIVE_STATUSES: ['Нове', 'В роботі', 'Проміжний контроль', 'На перевірці', 'Виконано', 'Прострочено'],
    APPOINTMENT_STATUSES: ['Записаний', 'Прийом відбувся', 'Перенесено', "Клієнт не з'явився"],
    CLIENT_CASE_STATUSES: ['Активна', 'Замінено', 'Припинено', 'Завершено', 'Повернуто', 'Відмова'],
    CLIENT_CASE_ASSIGNED_TYPES: ['Працівник', 'Адвокат', 'Повернення', 'Відмова'],
    LEGAL_SERVICE_TYPES: [
      'здійснення представництва інтересів в суді',
      'здійснення представництва інтересів',
      'складення документів процесуального характеру',
      'здійснення представництва інтересів в інших державних органах, органах місцевого самоврядування, перед іншими особами',
      'здійснення представництва інтересів потерпілого',
      'з питання захисту'
    ],
    CLIENT_CASE_EXTRA_DOC_TYPES: [
      { value: 'auth', label: 'Наказ про уповноваження' },
      { value: 'replace', label: 'Наказ про заміну' },
      { value: 'poa', label: 'Довіреність' },
      { value: 'terminate', label: 'Наказ про припинення' }
    ],
    DOSSIER_CHECKLIST_ITEMS: [
      { key: 'grant_order', label: 'Наказ про надання БВПД', shortLabel: 'Наказ БВПД' },
      { key: 'auth_order', label: 'Наказ про уповноваження', shortLabel: 'Уповноваження' },
      { key: 'protocol_meeting', label: 'Протокол зустрічі з клієнтом (≤ 7 роб. дн.)', shortLabel: 'Протокол (≤7 дн.)' },
      { key: 'act_docs', label: 'Акт приймання-передачі документів', shortLabel: 'Акт док.' },
      { key: 'procedural_doc', label: 'Процесуальний документ / заява / позов', shortLabel: 'Проц. док.' },
      { key: 'anketa', label: "Анкета зворотного зв'язку", shortLabel: 'Анкета' },
      { key: 'zvit', label: 'Звіт про надання БВПД (Додаток 4)', shortLabel: 'Звіт' }
    ],
    DIRECTORY_CATEGORIES: [
      'Суд',
      'ДРАЦС / ЦНАП',
      'Соціальний захист / ПФУ',
      'ДПС / ДМС / ДВС',
      'Органи опіки та ОМС',
      'Поліція / Прокутура / Інше'
    ],
    DIRECTORY_DISTRICTS: [
      'м. Одеса',
      'Одеський район',
      'Біляївка',
      'Доброслав',
      'Овідіополь',
      'Чорноморськ / Південне',
      'Одеська область'
    ],
    CLIENT_CATEGORIES: [
      'п. 1 - Малозабезпечені особи',
      'п. 1 - Особи з інвалідністю',
      'п. 2 – Діти',
      'п. 9 – Засуджені та особи, взяті под варту',
      'п. 10 – Біженці',
      'п. 11 – Іноземці та особи без громадянства',
      'п. 12 – Особи без громадянства (заява)',
      'п. 13 – Особи без документів',
      'п. 14 – Внутрішньо переміщені особи (ВПО)',
      'п. 15 – Особи, які подали заяву на ВПО',
      'п. 16 – Жителі окупованих територій / зон бойових дій',
      "п. 17 – Ветерани війни та сім'ї загиблих",
      'п. 18 – Особи, які звернулися за статусом ветерана',
      'п. 19 – Особливі заслуги / жертви нацизму',
      'п. 20 – Реабілітовані',
      'п. 21 – Постраждалі від торгівлі людьми',
      'п. 22 – Постраждалі від домашнього насильства',
      'п. 23 – Потерпілі від катувань / сексуал. насильства',
      'п. 24 – Обмеження дієздатності',
      'п. 25 – Психіатрична допомога',
      'п. 26 – Викривачі корупції',
      'п. 27 – Повідомлення про активи (санкції)',
      'п. 28 – Позбавлені свободи (агресія РФ)',
      'п. 28-1 – Родичі зниклих безвісти',
      'п. 29 – Відновлення документів для компенсації'
    ],
    FREQUENCIES: [
      { value: 'weekly', label: 'Щотижня' },
      { value: 'monthly', label: 'Щомісяця' },
      { value: 'quarterly', label: 'Щокварталу' }
    ]
  };

  var INITIAL_BUREAUS = [
    {
      id: 'B1',
      name: 'Одеське бюро правничої допомоги № 1',
      short_name: 'Бюро № 1',
      address: 'м. Одеса, вул. Разумовська, 37',
      mail_address: '',
      phone: '(048) 763-05-75',
      shelter_address: '',
      is_active: true,
      inactive_from_date: '',
      inactive_to_date: '',
      inactive_time_from: '',
      inactive_time_to: '',
      inactive_reason: ''
    },
    {
      id: 'B3',
      name: 'Одеське бюро правничої допомоги № 3',
      short_name: 'Бюро № 3',
      address: 'м. Одеса, вул. Академіка Заболотного, 6',
      mail_address: '',
      phone: '(048) 758-05-13',
      shelter_address: '',
      is_active: true,
      inactive_from_date: '',
      inactive_to_date: '',
      inactive_time_from: '',
      inactive_time_to: '',
      inactive_reason: ''
    },
    {
      id: 'B4',
      name: 'Одеське бюро правничої допомоги № 4',
      short_name: 'Бюро № 4',
      address: 'м. Одеса, вул. Павла Зеленого (колишня Коблевська), 41',
      mail_address: '',
      phone: '(048) 726-14-45',
      shelter_address: '',
      is_active: true,
      inactive_from_date: '',
      inactive_to_date: '',
      inactive_time_from: '',
      inactive_time_to: '',
      inactive_reason: ''
    },
    {
      id: 'BIL',
      name: 'Біляївське бюро правничої допомоги',
      short_name: 'Біляївське',
      address: 'вул. Кіпенка, 6, м. Біляївка, Одеський район, Одеська область, 67602',
      mail_address: '',
      phone: '(04852) 2-12-22',
      shelter_address: '',
      is_active: true,
      inactive_from_date: '',
      inactive_to_date: '',
      inactive_time_from: '',
      inactive_time_to: '',
      inactive_reason: ''
    },
    {
      id: 'DOB',
      name: 'Доброславське бюро правничої допомоги',
      short_name: 'Доброславське',
      address: 'вул. Центральна, 75, с-ще. Доброслав, Одеський р-н., Одеська обл., 67500',
      mail_address: '',
      phone: '(04855) 9-16-16',
      shelter_address: '',
      is_active: true,
      inactive_from_date: '',
      inactive_to_date: '',
      inactive_time_from: '',
      inactive_time_to: '',
      inactive_reason: ''
    },
    {
      id: 'B6',
      name: 'Овідіопольське бюро правничої допомоги',
      short_name: 'Овідіопольське',
      address: 'вул. Тараса Шевченка, 169, с. Овідіополь, Одеський район., Одеська область – кабінет 311',
      mail_address: '',
      phone: '(048) 726-14-45',
      shelter_address: '',
      is_active: true,
      inactive_from_date: '',
      inactive_to_date: '',
      inactive_time_from: '',
      inactive_time_to: '',
      inactive_reason: ''
    }
  ];

  var INITIAL_STAFF = [
    {
      id: 'S01',
      full_name: 'Туровський Ігор Сергійович',
      position: 'Начальник Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги',
      short_position: 'Начальник відділу',
      bureau_id: 'DEPT',
      email: 'ihor.turovskyi@legalaid.od.ua',
      phone: '(048) 726-14-45',
      role: 'ADMIN',
      telegram_chat_id: '',
      is_active: true
    },
    {
      id: 'S02',
      full_name: 'Пучкова Інна Василівна',
      position: 'Заступник начальника Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги',
      short_position: 'Заступник начальника відділу',
      bureau_id: 'DEPT',
      email: 'inna.puchkova@legalaid.od.ua',
      phone: '(048) 726-14-45',
      role: 'ADMIN',
      telegram_chat_id: '',
      is_active: true
    },
    {
      id: 'S03',
      full_name: 'Кононенко Марина Олександрівна',
      position: 'Юрист',
      short_position: 'Юрист',
      bureau_id: 'B1',
      email: 'maryna.kononenko@legalaid.od.ua',
      phone: '(048) 763-05-75',
      role: 'USER',
      telegram_chat_id: '',
      is_active: true
    },
    {
      id: 'S04',
      full_name: 'Антоновська Богдана Вячеславівна',
      position: 'Юрист',
      short_position: 'Юрист',
      bureau_id: 'B3',
      email: 'bohdana.antonovska@legalaid.od.ua',
      phone: '(048) 758-05-13',
      role: 'USER',
      telegram_chat_id: '',
      is_active: true
    },
    {
      id: 'S05',
      full_name: 'Пихтін Максим Олегович',
      position: 'Начальник бюро',
      short_position: 'Начальник бюро',
      bureau_id: 'B4',
      email: 'maksym.pykhtin@legalaid.od.ua',
      phone: '(048) 726-14-45',
      role: 'BUREAU_HEAD',
      telegram_chat_id: '',
      is_active: true
    },
    {
      id: 'S06',
      full_name: 'Кривопиша Анастасія Олександрівна',
      position: 'Юрист',
      short_position: 'Юрист',
      bureau_id: 'B4',
      email: 'anastasiia.kryvopysha@legalaid.od.ua',
      phone: '(048) 726-14-45',
      role: 'USER',
      telegram_chat_id: '',
      is_active: true
    },
    {
      id: 'S07',
      full_name: 'Гой Ірина Михайлівна',
      position: 'Юрист',
      short_position: 'Юрист',
      bureau_id: 'B4',
      email: 'iryna.hoi@legalaid.od.ua',
      phone: '(048) 726-14-45',
      role: 'USER',
      telegram_chat_id: '',
      is_active: true
    },
    {
      id: 'S08',
      full_name: 'Віюк Валерія Юріївна',
      position: 'Помічник юриста',
      short_position: 'Помічник юриста',
      bureau_id: 'B4',
      email: 'valeriia.viiuk@legalaid.od.ua',
      phone: '(048) 726-14-45',
      role: 'USER',
      telegram_chat_id: '',
      is_active: true
    },
    {
      id: 'S09',
      full_name: 'Кіцнак Катерина Миколаївна',
      position: 'Помічник юриста',
      short_position: 'Помічник юриста',
      bureau_id: 'B4',
      email: 'kateryna.kitsnak@legalaid.od.ua',
      phone: '(048) 726-14-45',
      role: 'USER',
      telegram_chat_id: '',
      is_active: true
    },
    {
      id: 'S10',
      full_name: 'Олефір Вікторія Миколаївна',
      position: 'Юрист',
      short_position: 'Юрист',
      bureau_id: 'BIL',
      email: 'viktoriia.olefir@legalaid.od.ua',
      phone: '(04852) 2-12-22',
      role: 'USER',
      telegram_chat_id: '',
      is_active: true
    },
    {
      id: 'S11',
      full_name: 'Мацуєва Ірина Леонідівна',
      position: 'Помічник юриста',
      short_position: 'Помічник юриста',
      bureau_id: 'DOB',
      email: 'iryna.matsuieva@legalaid.od.ua',
      phone: '(04855) 9-16-16',
      role: 'USER',
      telegram_chat_id: '',
      is_active: true
    }
  ];

  var INITIAL_DIRECTORY_ORGS = [
    {
      id: 'ORG-01',
      category: 'Суд',
      name: 'Київський районний суд міста Одеси',
      short_name: 'Київський райсуд м. Одеси',
      district: 'м. Одеса',
      address: '65080, м. Одеса, вул. Варненська, 3-б',
      edrpou: '02892890',
      email: 'inbox@ki.od.court.gov.ua',
      phone: '(048) 718-99-11',
      court_fee_info: 'Рахунок судового збору за реквізитами Казначейства м. Одеса (код ЄДРПОУ суду 02892890)',
      notes: 'Підсудність Київського району м. Одеси',
      is_active: true
    },
    {
      id: 'ORG-02',
      category: 'Суд',
      name: 'Приморський районний суд міста Одеси',
      short_name: 'Приморський райсуд м. Одеси',
      district: 'м. Одеса',
      address: '65029, м. Одеса, вул. Балківська, 33',
      edrpou: '02892915',
      email: 'inbox@pm.od.court.gov.ua',
      phone: '(048) 784-71-50',
      court_fee_info: 'Призначення: *;101;РНОКПП;Судовий збір, за позовом ... (Приморський райсуд м. Одеси)',
      notes: 'Підсудність Приморського району м. Одеси',
      is_active: true
    },
    {
      id: 'ORG-03',
      category: 'Суд',
      name: 'Хаджибейський районний суд міста Одеси',
      short_name: 'Хаджибейський райсуд м. Одеси',
      district: 'м. Одеса',
      address: '65033, м. Одеса, вул. Василя Стуса, 1-а',
      edrpou: '02892909',
      email: 'inbox@ml.od.court.gov.ua',
      phone: '(048) 733-53-53',
      court_fee_info: 'Реквізити на офіційній сторінці суду на порталі «Судова влада України»',
      notes: 'Колишній Малиновський районний суд міста Одеси (перейменовано у 2025 р.)',
      is_active: true
    },
    {
      id: 'ORG-04',
      category: 'Суд',
      name: 'Пересипський районний суд міста Одеси',
      short_name: 'Пересипський райсуд м. Одеси',
      district: 'м. Одеса',
      address: '65003, м. Одеса, вул. Чорноморського козацтва, 68',
      edrpou: '02892921',
      email: 'inbox@su.od.court.gov.ua',
      phone: '(048) 716-54-54',
      court_fee_info: 'Призначення: *;101;РНОКПП;Судовий збір, за позовом ...',
      notes: 'Колишній Суворовський районний суд міста Одеси (перейменовано у 2025 р.)',
      is_active: true
    },
    {
      id: 'ORG-05',
      category: 'Суд',
      name: 'Одеський апеляційний суд',
      short_name: 'Одеський апеляційний суд',
      district: 'м. Одеса',
      address: '65078, м. Одеса, вул. Івана та Юрія Лип, 24-а',
      edrpou: '42264551',
      email: 'inbox@oda.court.gov.ua',
      phone: '(048) 705-55-55',
      court_fee_info: 'Апеляційна скарга: 150% ставки за подання позовної заяви (перевіряти реквізити апеляційного суду)',
      notes: 'Апеляційний перегляд цивільних та кримінальних справ Одеської області',
      is_active: true
    },
    {
      id: 'ORG-06',
      category: 'Суд',
      name: 'Одеський окружний адміністративний суд',
      short_name: 'Одеський окружний адмінсуд',
      district: 'м. Одеса',
      address: '65062, м. Одеса, Фонтанська дорога, 14',
      edrpou: '35161077',
      email: 'inbox@adm.od.court.gov.ua',
      phone: '(048) 705-41-55',
      court_fee_info: 'Адміністративні спори (п. 3 ч. 2 ст. 4 ЗУ «Про судовий збір»)',
      notes: 'Публічно-правові спори першої інстанції',
      is_active: true
    },
    {
      id: 'ORG-07',
      category: 'Суд',
      name: "П'ятий апеляційний адміністративний суд",
      short_name: '5 ААС',
      district: 'м. Одеса',
      address: '65039, м. Одеса, просп. Гагаріна, 19-а',
      edrpou: '42261917',
      email: 'inbox@5aa.court.gov.ua',
      phone: '(048) 722-72-20',
      court_fee_info: 'Апеляційний розгляд адмінсправ (150% ставки 1 інстанції)',
      notes: 'Південний апеляційний округ',
      is_active: true
    },
    {
      id: 'ORG-08',
      category: 'Суд',
      name: 'Господарський суд Одеської області',
      short_name: 'Госпсуд Одеської обл.',
      district: 'м. Одеса',
      address: '65119, м. Одеса, просп. Шевченка, 29',
      edrpou: '03500024',
      email: 'inbox@od.arbitr.gov.ua',
      phone: '(0482) 307-950',
      court_fee_info: 'Господарські спори (1,5% ціни позову / 1 ПМПО немайновий)',
      notes: '',
      is_active: true
    },
    {
      id: 'ORG-09',
      category: 'Суд',
      name: 'Південно-західний апеляційний господарський суд',
      short_name: 'ПЗАГС',
      district: 'м. Одеса',
      address: '65119, м. Одеса, просп. Шевченка, 29',
      edrpou: '42254614',
      email: 'inbox@sw.arbitr.gov.ua',
      phone: '(0482) 301-420',
      court_fee_info: 'Апеляція по господарських справах (150%)',
      notes: '',
      is_active: true
    },
    {
      id: 'ORG-10',
      category: 'Суд',
      name: 'Біляївський районний суд Одеської області',
      short_name: 'Біляївський райсуд',
      district: 'Біляївка',
      address: '67602, Одеська обл., Одеський р-н, м. Біляївка, вул. Кіпенка, 1',
      edrpou: '02892625',
      email: 'inbox@bl.od.court.gov.ua',
      phone: '(04852) 2-52-00',
      court_fee_info: 'Місцевий загальний суд',
      notes: 'Обслуговується Біляївським бюро ПД',
      is_active: true
    },
    {
      id: 'ORG-11',
      category: 'Суд',
      name: 'Доброславський районний суд Одеської області',
      short_name: 'Доброславський райсуд',
      district: 'Доброслав',
      address: '67500, Одеська обл., Одеський р-н, с-ще Доброслав, вул. Центральна, 56',
      edrpou: '02892789',
      email: 'inbox@km.od.court.gov.ua',
      phone: '(04855) 9-12-30',
      court_fee_info: 'Місцевий загальний суд',
      notes: 'Колишній Комінтернівський районний суд Одеської області (перейменовано у 2025 р.). Обслуговується Доброславським бюро ПД',
      is_active: true
    },
    {
      id: 'ORG-12',
      category: 'Суд',
      name: 'Овідіопольський районний суд Одеської області',
      short_name: 'Овідіопольський райсуд',
      district: 'Овідіополь',
      address: '67801, Одеська обл., Одеський р-н, с-ще Овідіополь, вул. Берегова, 9',
      edrpou: '02892849',
      email: 'inbox@ov.od.court.gov.ua',
      phone: '(04851) 3-13-02',
      court_fee_info: 'Місцевий загальний суд',
      notes: 'Обслуговується Овідіопольським бюро ПД',
      is_active: true
    },
    {
      id: 'ORG-13',
      category: 'Суд',
      name: 'Чорноморський міський суд Одеської області',
      short_name: 'Чорноморський міський суд',
      district: 'Чорноморськ / Південне',
      address: '68001, Одеська обл., м. Чорноморськ, вул. Віталія Шума, 2',
      edrpou: '26449724',
      email: 'inbox@il.od.court.gov.ua',
      phone: '(04868) 6-14-31',
      court_fee_info: 'Місцевий загальний суд (колишній Іллічівський)',
      notes: '',
      is_active: true
    },
    {
      id: 'ORG-14',
      category: 'Суд',
      name: 'Південнівський міський суд Одеської області',
      short_name: 'Південнівський міський суд',
      district: 'Чорноморськ / Південне',
      address: '65481, Одеська обл., м. Південне, вул. Хіміків, 22',
      edrpou: '22503399',
      email: 'inbox@ug.od.court.gov.ua',
      phone: '(04842) 2-40-50',
      court_fee_info: 'Місцевий загальний суд (колишній Южненський)',
      notes: '',
      is_active: true
    },
    {
      id: 'ORG-15',
      category: 'ДРАЦС / ЦНАП',
      name: 'Департамент надання адміністративних послуг Одеської міської ради (ЦНАП)',
      short_name: 'ЦНАП м. Одеси',
      district: 'м. Одеса',
      address: '65017, м. Одеса, вул. Косовська, 2-д',
      edrpou: '38226516',
      email: 'cnap@omr.gov.ua',
      phone: '(048) 705-55-55',
      court_fee_info: '',
      notes: 'Витяги з реєстру ТГ, паспортні послуги, ВПО, субсидії, нерухомість',
      is_active: true
    },
    {
      id: 'ORG-16',
      category: 'ДРАЦС / ЦНАП',
      name: 'Відділ державної реєстрації актів цивільного стану у місті Одесі Південного МУ Мін’юсту',
      short_name: 'ДРАЦС м. Одеси',
      district: 'м. Одеса',
      address: '65005, м. Одеса, вул. Середньофонтанська, 30-б',
      edrpou: '43315529',
      email: 'vcs@od.minjust.gov.ua',
      phone: '(048) 705-12-50',
      court_fee_info: '',
      notes: 'Дублікати свідоцтв про народження, шлюб, смерть, витяги з ДРАЦС',
      is_active: true
    },
    {
      id: 'ORG-17',
      category: 'Соціальний захист / ПФУ',
      name: 'Головне управління Пенсійного фонду України в Одеській області',
      short_name: 'ГУ ПФУ в Одеській обл.',
      district: 'Одеська область',
      address: '65107, м. Одеса, вул. Канатна, 83',
      edrpou: '20987385',
      email: 'gu@od.pfu.gov.ua',
      phone: '(048) 705-17-01',
      court_fee_info: '',
      notes: 'Пенсійні справи, перерахунок пенсій, довідки ОК-5/ОК-7, житлові субсидії',
      is_active: true
    },
    {
      id: 'ORG-18',
      category: 'Соціальний захист / ПФУ',
      name: 'Департамент праці та соціальної політики Одеської міської ради',
      short_name: 'Департамент соцполітики ОМР',
      district: 'м. Одеса',
      address: '65078, м. Одеса, вул. Косовська, 2-д',
      edrpou: '36290160',
      email: 'dpsp@omr.gov.ua',
      phone: '(048) 705-10-90',
      court_fee_info: '',
      notes: 'Довідки ВПО, статус малозабезпечених, соціальні виплати, опіка повнолітніх',
      is_active: true
    },
    {
      id: 'ORG-19',
      category: 'ДПС / ДМС / ДВС',
      name: 'Головне управління ДПС в Одеській області',
      short_name: 'ГУ ДПС в Одеській обл.',
      district: 'Одеська область',
      address: '65044, м. Одеса, вул. Семінарська, 5',
      edrpou: '44069166',
      email: 'od.official@tax.gov.ua',
      phone: '(0482) 300-260',
      court_fee_info: '',
      notes: 'Довідки про доходи (ДРФО) для підтвердження права на БВПД, РНОКПП',
      is_active: true
    },
    {
      id: 'ORG-20',
      category: 'ДПС / ДМС / ДВС',
      name: 'Головне управління Державної міграційної служби в Одеській області',
      short_name: 'ГУ ДМС в Одеській обл.',
      district: 'Одеська область',
      address: '65045, м. Одеса, вул. Преображенська, 44',
      edrpou: '37811384',
      email: 'od@dmsu.gov.ua',
      phone: '(048) 705-31-68',
      court_fee_info: '',
      notes: 'Паспортизація, особи без громадянства, посвідки на проживання, біженці',
      is_active: true
    },
    {
      id: 'ORG-21',
      category: 'ДПС / ДМС / ДВС',
      name: 'Управління забезпечення примусового виконання рішень в Одеській області Південного МУ Мін’юсту (ДВС)',
      short_name: 'ДВС Одеської області',
      district: 'Одеська область',
      address: '65007, м. Одеса, вул. Старопортофранківська, 71',
      edrpou: '43315529',
      email: 'info_dvs@od.minjust.gov.ua',
      phone: '(048) 705-18-20',
      court_fee_info: '',
      notes: 'Виконавчі провадження, довідки про заборгованість з аліментів (АСВП)',
      is_active: true
    },
    {
      id: 'ORG-22',
      category: 'Органи опіки та ОМС',
      name: 'Служба у справах дітей Одеської міської ради',
      short_name: 'Служба у справах дітей ОМР',
      district: 'м. Одеса',
      address: '65091, м. Одеса, вул. Косовська, 2-д',
      edrpou: '26303305',
      email: 'ssd@omr.gov.ua',
      phone: '(048) 753-14-37',
      court_fee_info: '',
      notes: 'Висновки органу опіки та піклування у сімейних спорах щодо дітей',
      is_active: true
    }
  ];

  function toIsoDate(dateObj) {
    var y = dateObj.getFullYear();
    var m = String(dateObj.getMonth() + 1).padStart(2, '0');
    var d = String(dateObj.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function shiftDays(baseDate, offsetDays) {
    var d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
    d.setDate(d.getDate() + offsetDays);
    return toIsoDate(d);
  }

  function getMondayOfWeek(baseDate) {
    var d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
    var day = d.getDay();
    var diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    return d;
  }

  function createInitialSeedData() {
    var now = new Date();
    var today = toIsoDate(now);
    var yesterday = shiftDays(now, -1);
    var twoDaysAgo = shiftDays(now, -2);
    var tomorrow = shiftDays(now, 1);
    var plus3 = shiftDays(now, 3);
    var plus5 = shiftDays(now, 5);
    var plus7 = shiftDays(now, 7);
    var monday = getMondayOfWeek(now);
    var compactToday = today.replace(/-/g, '');
    var compactTomorrow = tomorrow.replace(/-/g, '');

    var availability = [];
    // Заповнюємо поточний тиждень (Пн-Пт) реалістичними статусами для демонстрації Smart-блокування
    var dayIdx;
    for (dayIdx = 0; dayIdx < 5; dayIdx++) {
      var dateStr = shiftDays(monday, dayIdx);
      availability.push({
        id: 'AV-S04-' + dateStr,
        staff_id: 'S04',
        date: dateStr,
        status: dayIdx === 3 ? 'Чергування 0 800' : 'На робочому місці',
        note: dayIdx === 3 ? 'Лінія 0 800 213 103 (09:00–18:00)' : ''
      });
      availability.push({
        id: 'AV-S08-' + dateStr,
        staff_id: 'S08',
        date: dateStr,
        status: (dayIdx === 0 || dayIdx === 1) ? 'Лікарняний' : 'На робочому місці',
        note: (dayIdx === 0 || dayIdx === 1) ? 'Листок непрацездатності' : ''
      });
      availability.push({
        id: 'AV-S11-' + dateStr,
        staff_id: 'S11',
        date: dateStr,
        status: dateStr === today ? 'Виїзний прийом' : 'На робочому місці',
        note: dateStr === today ? 'Виїзне консультування у Доброславській громаді' : ''
      });
      if (dayIdx === 4) {
        availability.push({
          id: 'AV-S02-' + dateStr,
          staff_id: 'S02',
          date: dateStr,
          status: 'Відпустка',
          note: 'Щорічна основна відпустка'
        });
      }
    }

    // Якщо поточний день випадає на вихідний (Сб/Нд), додаємо статус для демонстрації Smart-блокування
    var hasS11Today = availability.some(function (a) { return a.staff_id === 'S11' && a.date === today; });
    if (!hasS11Today) {
      availability.push({
        id: 'AV-S11-' + today,
        staff_id: 'S11',
        date: today,
        status: 'Виїзний прийом',
        note: 'Виїзне консультування у Доброславській громаді'
      });
    }

    return {
      Bureaus: INITIAL_BUREAUS.map(function (b) { return Object.assign({}, b); }),
      Staff: INITIAL_STAFF.map(function (s) {
        return Object.assign({ acting_head_mode: '', acting_head_from: '', acting_head_to: '' }, s);
      }),
      Tasks: [
        {
          id: 'TSK-101',
          created_at: twoDaysAgo + 'T09:15:00',
          author_id: 'S01',
          bureau_id: 'B4',
          assignee_id: 'S05',
          title: 'Підготовка процесуального звернення у справі № 522/1840/26 (КІАС-2026-08914)',
          description: 'Сформувати пакет документів для представництва інтересів клієнта та зареєструвати вихідний лист в АСКОД.',
          priority: 'Терміновий',
          deadline: yesterday,
          status: 'Прострочено',
          report_text: '',
          closed_at: ''
        },
        {
          id: 'TSK-102',
          created_at: twoDaysAgo + 'T11:00:00',
          author_id: 'S02',
          bureau_id: 'B3',
          assignee_id: 'S04',
          title: 'Щомісячний звіт щодо правопросвітницьких заходів (АСКОД-11/27-402)',
          description: 'Звести інформацію про проведені лекції, консультації та поширені буклети за поточний місяць.',
          priority: 'Важливий',
          deadline: today,
          status: 'В роботі',
          report_text: '',
          closed_at: ''
        },
        {
          id: 'TSK-103',
          created_at: yesterday + 'T14:20:00',
          author_id: 'S01',
          bureau_id: 'B1',
          assignee_id: 'S03',
          title: 'Консультація ВПО щодо відновлення документів про право власності (КІАС-2026-09102)',
          description: 'Надати роз’яснення щодо порядку отримання дублікатів правовстановлюючих документів та подати звіт.',
          priority: 'Звичайний',
          deadline: plus3,
          status: 'На перевірці',
          report_text: 'КІАС-2026-09102 — надано вичерпну консультацію, сформовано алгоритм звернення до ЦНАП.',
          closed_at: ''
        },
        {
          id: 'TSK-104',
          created_at: yesterday + 'T16:10:00',
          author_id: 'S02',
          bureau_id: 'BIL',
          assignee_id: 'S10',
          title: 'Виїзний прийом у Біляївській територіальній громаді',
          description: 'Організувати мобільний консультаційний пункт та зафіксувати звернення в КІАС.',
          priority: 'Звичайний',
          deadline: plus5,
          status: 'Нове',
          report_text: '',
          closed_at: ''
        },
        {
          id: 'TSK-105',
          created_at: twoDaysAgo + 'T10:00:00',
          author_id: 'S05',
          bureau_id: 'B4',
          assignee_id: 'S06',
          title: 'Правовий супровід звернення щодо призначення пенсії по інвалідності',
          description: 'Перевірити комплект довідок та підготувати проєкт заяви до ПФУ.',
          priority: 'Важливий',
          deadline: tomorrow,
          status: 'В роботі',
          report_text: '',
          closed_at: ''
        },
        {
          id: 'TSK-106',
          created_at: twoDaysAgo + 'T09:00:00',
          author_id: 'S01',
          bureau_id: 'B4',
          assignee_id: 'S07',
          title: 'Звірка реєстру талонів попереднього запису за тиждень',
          description: 'Підтвердити явку клієнтів та оновити статуси в системі обліку.',
          priority: 'Звичайний',
          deadline: yesterday,
          status: 'Виконано',
          report_text: 'Вих. № 398-АСКОД — звірку проведено по всіх записах бюро № 4.',
          closed_at: yesterday + 'T17:15:00'
        }
      ],
      Directives: [
        {
          id: 'DIR-201',
          created_at: twoDaysAgo + 'T09:30:00',
          initiator: 'Начальник Південного управління',
          askod_ref: 'АСКОД № 04-12/891',
          summary: 'Узагальнення практики надання БПД ветеранам війни та членам їхніх сімей (аналітична довідка по 6 бюро)',
          bureau_id: 'B4',
          assignee_id: 'S02',
          intermediate_date: today,
          deadline: plus3,
          status: 'Проміжний контроль',
          result_text: ''
        },
        {
          id: 'DIR-202',
          created_at: yesterday + 'T10:15:00',
          initiator: 'Начальник Одеського відділу',
          askod_ref: 'АСКОД № 11-08/442',
          summary: 'Перевірка доступності найближчих укриттів та актуалізація адрес у талонах запису для бюро № 1, № 3 та № 4',
          bureau_id: 'B4',
          assignee_id: 'S05',
          intermediate_date: today,
          deadline: tomorrow,
          status: 'В роботі',
          result_text: ''
        },
        {
          id: 'DIR-203',
          created_at: twoDaysAgo + 'T15:00:00',
          initiator: 'Начальник Одеського відділу',
          askod_ref: 'Протокол № 14',
          summary: 'Проведення виїзного консультування у Доброславській селищній раді із земельних та спадкових питань',
          bureau_id: 'DOB',
          assignee_id: 'S11',
          intermediate_date: today,
          deadline: plus5,
          status: 'В роботі',
          result_text: ''
        },
        {
          id: 'DIR-204',
          created_at: twoDaysAgo + 'T11:40:00',
          initiator: 'Начальник Південного управління',
          askod_ref: 'АСКОД № 04-12/870',
          summary: 'Погодження графіка чергувань юристів на єдиній телефонній лінії 0 800 213 103 на наступний місяць',
          bureau_id: 'B1',
          assignee_id: 'S03',
          intermediate_date: yesterday,
          deadline: plus7,
          status: 'В роботі',
          result_text: ''
        }
      ],
      Appointments: [
        {
          id: 'APT-301',
          ticket_number: 'БПД-' + compactToday + '-0900',
          bureau_id: 'B4',
          staff_id: 'S06',
          visit_date: today,
          visit_time: '09:00',
          client_name: 'Савченко Олена Петрівна',
          client_phone: '+38 (067) 412-88-19',
          is_repeat: true,
          status: 'Записаний',
          created_by: 'S05'
        },
        {
          id: 'APT-302',
          ticket_number: 'БПД-' + compactToday + '-1000',
          bureau_id: 'B1',
          staff_id: 'S03',
          visit_date: today,
          visit_time: '10:00',
          client_name: 'Мельник Віктор Іванович',
          client_phone: '+38 (050) 903-14-55',
          is_repeat: false,
          status: 'Прийом відбувся',
          created_by: 'S03'
        },
        {
          id: 'APT-303',
          ticket_number: 'БПД-' + compactToday + '-1400',
          bureau_id: 'B3',
          staff_id: 'S04',
          visit_date: today,
          visit_time: '14:00',
          client_name: 'Бондаренко Тетяна Сергіївна',
          client_phone: '+38 (093) 224-71-08',
          is_repeat: false,
          status: 'Записаний',
          created_by: 'S04'
        },
        {
          id: 'APT-304',
          ticket_number: 'БПД-' + compactToday + '-1430',
          bureau_id: 'B4',
          staff_id: 'S07',
          visit_date: today,
          visit_time: '14:30',
          client_name: 'Коваленко Дмитро Олександрович',
          client_phone: '+38 (066) 519-33-40',
          is_repeat: true,
          status: 'Записаний',
          created_by: 'S05'
        },
        {
          id: 'APT-305',
          ticket_number: 'БПД-' + compactToday + '-1530',
          bureau_id: 'BIL',
          staff_id: 'S10',
          visit_date: today,
          visit_time: '15:30',
          client_name: 'Лисенко Наталія Григорівна',
          client_phone: '+38 (097) 841-10-22',
          is_repeat: false,
          status: 'Записаний',
          created_by: 'S10'
        },
        {
          id: 'APT-306',
          ticket_number: 'БПД-' + compactToday + '-1600',
          bureau_id: 'B4',
          staff_id: '',
          visit_date: today,
          visit_time: '16:00',
          client_name: 'Гончаренко Сергій Анатолійович',
          client_phone: '+38 (063) 715-09-31',
          is_repeat: false,
          status: 'Записаний',
          created_by: 'S09'
        },
        {
          id: 'APT-307',
          ticket_number: 'БПД-' + compactTomorrow + '-1400',
          bureau_id: 'B1',
          staff_id: 'S03',
          visit_date: tomorrow,
          visit_time: '14:00',
          client_name: 'Ткачук Інна Володимирівна',
          client_phone: '+38 (068) 311-44-05',
          is_repeat: false,
          status: 'Записаний',
          created_by: 'S03'
        }
      ],
      Availability: availability,
      Clients: [],
      ClientCases: [],
      DirectoryOrgs: INITIAL_DIRECTORY_ORGS.slice(),
      RecurringTemplates: [
        {
          id: 'REC-01',
          title: 'Щотижневий звіт по зверненнях КІАС',
          description: 'Звірка зареєстрованих звернень у системі КІАС по всіх підпорядкованих бюро та подання зведеної інформації.',
          frequency: 'weekly',
          day_trigger: '5',
          target_bureau_ids: 'ALL',
          is_active: true
        },
        {
          id: 'REC-02',
          title: 'Щомісячний звіт щодо правопросвітницьких заходів',
          description: 'Узагальнення проведених правопросвітницьких заходів, публікацій та виїзних прийомів для передачі через АСКОД.',
          frequency: 'monthly',
          day_trigger: '28',
          target_bureau_ids: 'B1,B3,B4,BIL,DOB',
          is_active: true
        },
        {
          id: 'REC-03',
          title: 'Щоквартальний аналітичний огляд представництва інтересів у суді',
          description: 'Формування квартальної статистики по дорученнях на надання БВПД та результатах судового розгляду.',
          frequency: 'quarterly',
          day_trigger: '25',
          target_bureau_ids: 'B1,B3,B4,BIL',
          is_active: true
        }
      ]
    };
  }

  global.APP_CONFIG = APP_CONFIG;
  global.INITIAL_BUREAUS = INITIAL_BUREAUS;
  global.INITIAL_STAFF = INITIAL_STAFF;
  global.INITIAL_DIRECTORY_ORGS = INITIAL_DIRECTORY_ORGS;
  global.createInitialSeedData = createInitialSeedData;
})(window);
