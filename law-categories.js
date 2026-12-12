(function (global) {
  'use strict';

  var OTHER_SUBCATEGORY_LABEL = 'інша підкатегорія (вказати):';

  var BPD_LAW_CATEGORIES = [
    {
      category: 'Спадкове право',
      subcategories: [
        'спадкування за законом',
        'спадкування за заповітом',
        'прийняття спадщини та оформлення прав на неї',
        'оформлення заповіту/ спадковий договір',
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Сімейне право',
      subcategories: [
        'шлюб: укладення та розірвання',
        'позбавлення/поновлення батьківських прав',
        'визначення походження дитини/визнання або встановлення батьківства/материнства',
        'встановлення графіку побачень з дитиною (дітьми)/ порядок участі у вихованні дитини (дітей)',
        'визначення місця проживання дитини',
        'поділ спільного майна подружжя',
        'стягнення аліментів / утримання',
        'усиновлення, опіка та піклування над дітьми',
        'встановлення факту родинних відносин',
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Соціальне забезпечення',
      subcategories: [
        'державні допомоги, виплати, компенсації, у тому числі єПідтримка',
        'соціальні послуги',
        'соціальні гарантії',
        'отримання грошової допомоги у разі поранення, загибелі військовослужбовця',
        'отримання грошового забезпечення у випадку зникнення безвісти військовослужбовця',
        'отримання статусу внутрішньо переміщеної особи',
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Трудове право',
      subcategories: [
        'трудовий договір, призначення на посаду/ прийняття на роботу/ переведення',
        'розірвання трудового договору, звільнення',
        'ведення трудових книжок',
        'гарантії та компенсації',
        'оплата праці',
        'відпустка',
        'нещасний випадок на виробництві',
        'атестація/ дисциплінарні стягнення',
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Житлове право',
      subcategories: [
        'вирішення житлових спорів',
        'забезпечення жилим приміщенням',
        'квартирна плата та комунальні послуги',
        'користування жилим приміщенням',
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Пенсійне право',
      subcategories: [
        'призначення пенсії',
        'перерахунок пенсії',
        'виплата та припинення виплат пенсії',
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Цивільне право',
      subcategories: [
        'укладення, виконання, розірвання договорів, визнання їх недійсними',
        'захист прав споживачів',
        'відшкодування моральної та матеріальної шкоди',
        'право власності на майно',
        'особисті немайнові права фізичної особи',
        'компенсація за пошкоджене/зруйноване майно внаслідок збройної агресії російської федерації',
        'інтелектуальна власність',
        'освіта',
        'опіка та піклування, визнання особи недієздатною, обмежено дієздатною',
        'визнання особи безвісно відсутньою, оголошення її померлою',
        'позовна давність',
        'медична допомога',
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Цивільний процес',
      subcategories: [
        'встановлення фактів, що мають юридичне значення',
        'обмежувальний припис',
        'надання особі психіатричної допомоги у примусовому порядку',
        'звернення до суду в порядку наказного провадження',
        'забезпечення позову',
        'проведення експертизи',
        'докази та доказування',
        'судові виклики та повідомлення',
        'звернення до суду в порядку позовного провадження',
        'оскарження судового рішення в апеляційному порядку',
        'оскарження судового рішення в касаційному порядку',
        'перегляд судових рішень за нововиявленими або виключними обставинами',
        'судовий контроль за виконанням судових рішень',
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Земельне право',
      subcategories: [
        'приватизації земельних ділянок',
        'користування земельною ділянкою (оренда, сервітут, емфітевзис, суперфіцій)',
        'встановлення меж земельної ділянки',
        'оформлення документів на земельну ділянку',
        'набуття/відчуження земельної ділянки/земельного паю (договір купівлі-продажу, міни, дарування тощо)',
        'зміна цільового призначення земельної ділянки',
        'нормативно-грошова оцінка земельної ділянки',
        'вирішення земельних спорів',
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Адміністративне право',
      subcategories: [
        'оскарження рішень, дій та бездіяльності органів державної влади та органів місцевого самоврядування',
        'вчинення реєстраційних дій (права власності, користування майном тощо)',
        'отримання дозволів/ліцензій',
        'оформлення документів для перебування на території України',
        'перетин кордону',
        'оформлення документів (паспорт, посвідчення водія тощо)',
        'державна реєстрація актів цивільного стану (народження, смерті, зміна імені тощо, крім шлюбу)',
        'розгляд звернень та скарг громадян (порядок, строки, вимоги до оформлення)',
        'порядок надання безоплатної правничої допомоги',
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Адміністративне правопорушення',
      subcategories: [
        "права та обов'язки осіб, які беруть участь у справі про адміністративне правопорушення",
        'протокол про вчинення адміністративного правопорушення (винесення, оскарження)',
        'постанова про притягнення до адміністративної відповідальності (винесення, оскарження)',
        'адміністративна відповідальність',
        'апеляційне оскарження постанови про адміністративне правопорушення',
        'оплата адміністративного стягнення (штрафу)',
        "адміністративні правопорушення, пов'язані з військовою службою",
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Військове право',
      subcategories: [
        'мобілізація (призов, відстрочка, бронювання)',
        'проходження військової служби (призначення на посаду, переведення, зарахування в розпорядження)',
        'військово-лікарська комісія (проходження, оскарження)',
        'проходження військової служби іноземцями',
        'грошове забезпечення військовослужбовців (основні, додаткові, одноразові додаткові)',
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Виконання судових рішень',
      subcategories: [
        'пред’явлення виконавчих документів до виконання',
        'виконання рішень немайнового характеру',
        'звернення стягнення на заробітну плату, пенсію, стипендію та інші доходи боржника',
        'накладення та зняття арешту з майна/доходів боржника',
        'оскарження рішень, дій або бездіяльності виконавців та посадових осіб органів державної виконавчої служби',
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Податкове право',
      subcategories: [
        'сплата податків, зборів, інших обов’язкових платежів',
        'податкова знижка/податкова соціальна пільга',
        'податкова звітність',
        'декларування активів фізичних осіб',
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Кримінальне право',
      subcategories: [
        'кримінальна відповідальність',
        'примусові заходи медичного характеру',
        'звільнення від кримінальної відповідальності',
        'звільнення від покарання (його відбування)',
        'кримінальна відповідальність неповнолітніх',
        'судимість',
        'кримінальні правопорушення проти статевої свободи та статевої недоторканості особи (у тому числі, під час збройної агресії РФ)',
        "кримінальні правопорушення, пов'язані з військовою службою",
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Кримінальний процес',
      subcategories: [
        'повідомлення про вчинення кримінального правопорушення',
        "права та обов'язки потерпілого/свідка",
        'залучення захисника/ представника у кримінальному провадженні',
        'оскарження рішення, дій чи бездіяльності слідчого, слідчого судді, суду',
        'досудове розслідування',
        'провадження в суді першої інстанції',
        'провадження в суді апеляційної інстанції',
        'провадження в суді касаційної інстанції',
        'порядок подачі цивільного позову у кримінальному провадженні',
        'перегляд судових рішень за нововиявленими або виключними обставинами',
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Кримінально-виконавче право',
      subcategories: [
        "виконання покарань, не пов'язаних з позбавленням волі",
        'виконання покарання у виді позбавлення волі',
        'умови відбування покарання в колоніях',
        'праця засуджених до позбавлення волі',
        'виконання покарання у виді довічного позбавлення волі',
        'звільнення від відбування покарання/ допомога особам, які звільнені від відбування покарання, контроль і нагляд за ними',
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Виборче право',
      subcategories: [
        'виборчий процес',
        'виборчі комісії',
        'списки виборців',
        'інформаційне забезпечення виборів',
        'передвиборна агітація',
        'офіційні спостерігачі',
        'підготовка та проведення виборів',
        'оскарження рішень, дій чи бездіяльності, що стосуються виборчого процесу',
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Адміністративний процес',
      subcategories: [
        'звернення до суду в порядку позовного провадження',
        'забезпечення позову',
        'проведення експертизи',
        'докази та доказування',
        'судові виклики та повідомлення',
        'оскарження судового рішення в апеляційному порядку',
        'оскарження судового рішення в касаційному порядку',
        'процесуальні питання, пов’язані з виконанням судових рішень в адміністративних справах',
        'відновлення втраченого судового провадження',
        'перегляд судових рішень за нововиявленими або виключними обставинами',
        'судовий контроль за виконанням судових рішень',
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Господарське право',
      subcategories: [
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Господарський процес',
      subcategories: [
        'звернення до суду в порядку наказного провадження',
        'забезпечення позову',
        'проведення експертизи',
        'докази та доказування',
        'судові виклики та повідомлення',
        'звернення до суду в порядку позовного провадження',
        'оскарження судового рішення в апеляційному порядку',
        'оскарження судового рішення в касаційному порядку',
        'судовий контроль за виконанням судових рішень',
        OTHER_SUBCATEGORY_LABEL
      ]
    },
    {
      category: 'Інші питання',
      subcategories: [
        'допомога особі, яка постраждала від домашнього насильства',
        'допомога особі, яка постраждала від насильства за ознакою статі',
        'допомога особі, яка постраждала від торгівлі людьми',
        "допомога особі, яка постраждала від сексуального насильства, пов'язаного з конфліктом (СНПК)",
        OTHER_SUBCATEGORY_LABEL
      ]
    }
  ];

  var BPD_LAW_CATEGORY_LIST = BPD_LAW_CATEGORIES.map(function (item) {
    return item.category;
  });

  function normalizeLawCategoryName(catName) {
    var clean = String(catName || '').trim().replace(/:+$/, '').trim();
    if (!clean) return '';
    var lower = clean.toLowerCase();
    for (var i = 0; i < BPD_LAW_CATEGORIES.length; i++) {
      if (BPD_LAW_CATEGORIES[i].category.toLowerCase() === lower) {
        return BPD_LAW_CATEGORIES[i].category;
      }
    }
    return clean;
  }

  function getLawSubcategories(catName) {
    var clean = String(catName || '').trim().replace(/:+$/, '').trim().toLowerCase();
    if (!clean) return [];
    for (var i = 0; i < BPD_LAW_CATEGORIES.length; i++) {
      if (BPD_LAW_CATEGORIES[i].category.toLowerCase() === clean) {
        return BPD_LAW_CATEGORIES[i].subcategories.slice();
      }
    }
    return [];
  }

  function isOtherLawSubcategory(subcat) {
    return String(subcat || '').trim().toLowerCase().indexOf('інша підкатегорія') === 0;
  }

  function parseStoredLawSubcategory(catName, storedVal) {
    var raw = String(storedVal || '').trim();
    if (!raw) return { selectValue: '', customText: '' };
    var subs = getLawSubcategories(catName);
    var lower = raw.toLowerCase();
    for (var i = 0; i < subs.length; i++) {
      if (subs[i].toLowerCase() === lower) {
        return { selectValue: subs[i], customText: '' };
      }
    }
    if (isOtherLawSubcategory(raw)) {
      var afterColon = raw.replace(/^інша підкатегорія[^:]*:\s*/i, '').trim();
      return { selectValue: OTHER_SUBCATEGORY_LABEL, customText: afterColon };
    }
    return { selectValue: OTHER_SUBCATEGORY_LABEL, customText: raw };
  }

  function formatLawSubcategoryForSave(selectVal, customText) {
    var sel = String(selectVal || '').trim();
    if (!sel) return '';
    if (isOtherLawSubcategory(sel)) {
      return String(customText || '').trim();
    }
    return sel;
  }

  function parseUaRnokpp(raw) {
    var digits = String(raw || '').replace(/\D/g, '').slice(0, 10);
    if (digits.length !== 10) {
      return {
        digits: digits,
        is10Digits: false,
        checksumValid: false,
        birthDate: ''
      };
    }
    var weights = [-1, 5, 7, 9, 4, 6, 10, 5, 7];
    var sum = 0;
    for (var i = 0; i < 9; i++) {
      sum += Number(digits.charAt(i)) * weights[i];
    }
    var ctrl = (((sum % 11) + 11) % 11) % 10;
    var checksumValid = ctrl === Number(digits.charAt(9));

    var birthDate = '';
    var days = parseInt(digits.slice(0, 5), 10);
    if (!isNaN(days) && days > 0) {
      var baseMs = Date.UTC(1899, 11, 31);
      var dt = new Date(baseMs + days * 86400000);
      var y = dt.getUTCFullYear();
      var m = dt.getUTCMonth() + 1;
      var d = dt.getUTCDate();
      var now = new Date();
      var maxYear = now.getFullYear();
      if (y >= 1900 && y <= maxYear) {
        var todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
        if (dt.getTime() <= todayUtc) {
          birthDate = String(d).padStart(2, '0') + '.' + String(m).padStart(2, '0') + '.' + String(y);
        }
      }
    }

    return {
      digits: digits,
      is10Digits: true,
      checksumValid: checksumValid,
      birthDate: birthDate
    };
  }

  function isValidUaBirthDate(str) {
    var s = String(str || '').trim();
    var m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s);
    if (!m) return false;
    var day = parseInt(m[1], 10);
    var month = parseInt(m[2], 10);
    var year = parseInt(m[3], 10);
    var now = new Date();
    if (year < 1900 || year > now.getFullYear()) return false;
    if (month < 1 || month > 12) return false;
    var dt = new Date(year, month - 1, day);
    if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
      return false;
    }
    var todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    return dt.getTime() <= todayEnd.getTime();
  }

  function formatUaDateInputMask(raw) {
    var s = String(raw || '').trim();
    var isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (isoMatch) {
      return isoMatch[3] + '.' + isoMatch[2] + '.' + isoMatch[1];
    }
    var digits = s.replace(/\D/g, '').slice(0, 8);
    if (digits.length <= 2) return digits;
    if (digits.length <= 4) return digits.slice(0, 2) + '.' + digits.slice(2);
    return digits.slice(0, 2) + '.' + digits.slice(2, 4) + '.' + digits.slice(4, 8);
  }

  global.BPD_LAW_OTHER_SUBCATEGORY = OTHER_SUBCATEGORY_LABEL;
  global.BPD_LAW_CATEGORIES = BPD_LAW_CATEGORIES;
  global.BPD_LAW_CATEGORY_LIST = BPD_LAW_CATEGORY_LIST;
  global.normalizeLawCategoryName = normalizeLawCategoryName;
  global.getLawSubcategories = getLawSubcategories;
  global.isOtherLawSubcategory = isOtherLawSubcategory;
  global.parseStoredLawSubcategory = parseStoredLawSubcategory;
  global.formatLawSubcategoryForSave = formatLawSubcategoryForSave;
  global.parseUaRnokpp = parseUaRnokpp;
  global.isValidUaBirthDate = isValidUaBirthDate;
  global.formatUaDateInputMask = formatUaDateInputMask;
})(window);
