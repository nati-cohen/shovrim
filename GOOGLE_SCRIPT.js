const SHEET_LENDING = "נתונים";
const SHEET_VOUCHERS = "שוברים";
const SHEET_USERS = "מורשי כניסה";

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const SESSION_TTL_MS = 60 * 24 * 60 * 60 * 1000; // 60 days

function ensureColumns(sheet, requiredHeaders) {
  var lastCol = Math.max(1, sheet.getLastColumn());
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h || "").trim();
  });
  for (var i = 0; i < requiredHeaders.length; i++) {
    var colName = requiredHeaders[i];
    if (headers.indexOf(colName) === -1) {
      var newColIndex = headers.length + 1;
      sheet.getRange(1, newColIndex).setValue(colName);
      headers.push(colName);
    }
  }
  return headers;
}

function setupInitialEnvironment(ss) {
  var lendingSheet = ss.getSheetByName(SHEET_LENDING);
  if (!lendingSheet) {
    lendingSheet = ss.insertSheet(SHEET_LENDING);
    lendingSheet.appendRow(['id', 'itemName', 'person', 'date', 'status', 'phone', 'dueDate']);
  } else {
    ensureColumns(lendingSheet, ['id', 'itemName', 'person', 'date', 'status', 'phone', 'dueDate']);
  }

  var vouchersSheet = ss.getSheetByName(SHEET_VOUCHERS);
  if (!vouchersSheet) {
    vouchersSheet = ss.insertSheet(SHEET_VOUCHERS);
    vouchersSheet.appendRow(['id', 'name', 'expiry', 'balance', 'link', 'status', 'code', 'stores', 'cvv', 'cardExpiry', 'notes']);
  } else {
    ensureColumns(vouchersSheet, ['id', 'name', 'expiry', 'balance', 'link', 'status', 'code', 'stores', 'cvv', 'cardExpiry', 'notes']);
  }

  var usersSheet = ss.getSheetByName(SHEET_USERS);
  if (!usersSheet) {
    usersSheet = ss.insertSheet(SHEET_USERS);
    usersSheet.appendRow(['email']);
    // תוסיף כאן את המייל שלך ישירות למורשים
    usersSheet.appendRow(['netanel095@gmail.com']);
  }
}

function getSheetData(sheet) {
  if (!sheet) return [];
  var data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];
  var headers = data[0];
  var items = [];
  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    if (row[0]) {
      var obj = {};
      for (var j = 0; j < headers.length; j++) {
        var key = String(headers[j] || "").trim();
        if (!key) continue;
        obj[key] = row[j] === null || row[j] === undefined ? "" : String(row[j]);
      }
      items.push(obj);
    }
  }
  return items;
}

function writeRowByHeaders(sheet, rowIndex, item, textColumns) {
  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h || "").trim();
  });
  var rowValues = [];
  for (var j = 0; j < headers.length; j++) {
    var key = headers[j];
    var val = item[key];
    rowValues.push(val === null || val === undefined ? "" : String(val));
  }
  // Format sensitive columns as plain text BEFORE writing so leading zeros / MM/YY are preserved
  for (var t = 0; t < textColumns.length; t++) {
    var colIdx = headers.indexOf(textColumns[t]);
    if (colIdx !== -1) {
      sheet.getRange(rowIndex, colIdx + 1).setNumberFormat('@');
    }
  }
  sheet.getRange(rowIndex, 1, 1, headers.length).setValues([rowValues]);
}

function findRowById(sheet, id) {
  var data = sheet.getDataRange().getValues();
  var target = String(id);
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === target) {
      return i + 1; // 1-based sheet row index
    }
  }
  return -1;
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function isValidSessionToken(token) {
  if (!token) return false;
  var props = PropertiesService.getScriptProperties();
  var raw = props.getProperty('sess_' + token);
  if (!raw) return false;
  try {
    var parsed = JSON.parse(raw);
    if (parsed && parsed.expiresAt && parsed.expiresAt > Date.now()) {
      return true;
    }
    // Expired -> clean up
    props.deleteProperty('sess_' + token);
    return false;
  } catch (e) {
    return false;
  }
}

function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);
    var action = payload.action;
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    setupInitialEnvironment(ss);

    // 1. קבלת קוד אימות למייל
    if (action === 'requestOTP') {
      var email = String(payload.email || "").toLowerCase().trim();
      var usersSheet = ss.getSheetByName(SHEET_USERS);
      var data = usersSheet.getDataRange().getValues();
      var isAuthorized = false;
      for (var i = 1; i < data.length; i++) {
        if (data[i][0] && String(data[i][0]).toLowerCase().trim() === email) {
          isAuthorized = true;
          break;
        }
      }

      if (!isAuthorized) {
        return jsonResponse({ success: false, error: 'כתובת המייל אינה מורשית. אנא הוסף אותה לגיליון "מורשי כניסה".' });
      }

      var otp = Math.floor(100000 + Math.random() * 900000).toString();
      var otpRecord = JSON.stringify({ code: otp, expiresAt: Date.now() + OTP_TTL_MS });
      PropertiesService.getScriptProperties().setProperty('otp_' + email, otpRecord);

      MailApp.sendEmail({
        to: email,
        subject: "קוד התחברות לאפליקציה",
        htmlBody: "<div dir='rtl'><h2>קוד ההתחברות שלך הוא:</h2><h1 style='color:#4f46e5; font-size: 32px;'>" + otp + "</h1><p>הקוד תקף ל-10 דקות. אנא הזן אותו באפליקציה.</p></div>"
      });

      return jsonResponse({ success: true });
    }

    // 2. אימות הקוד והנפקת טוקן סשן
    if (action === 'verifyOTP') {
      var email = String(payload.email || "").toLowerCase().trim();
      var otp = String(payload.otp || "").trim();
      var props = PropertiesService.getScriptProperties();
      var rawOtp = props.getProperty('otp_' + email);

      if (!rawOtp) {
        return jsonResponse({ success: false, error: 'קוד שגוי או שפג תוקפו' });
      }

      var isValidOtp = false;
      try {
        var parsedOtp = JSON.parse(rawOtp);
        isValidOtp = parsedOtp.code === otp && parsedOtp.expiresAt > Date.now();
      } catch (err) {
        // Fallback for legacy plain OTP string
        isValidOtp = rawOtp === otp;
      }

      if (isValidOtp) {
        props.deleteProperty('otp_' + email);
        var token = Utilities.getUuid();
        var sessData = JSON.stringify({ email: email, expiresAt: Date.now() + SESSION_TTL_MS });
        props.setProperty('sess_' + token, sessData);
        return jsonResponse({ success: true, token: token });
      } else {
        return jsonResponse({ success: false, error: 'קוד שגוי או שפג תוקפו' });
      }
    }

    // התנתקות - ביטול הטוקן
    if (action === 'logout') {
      if (payload.token) {
        PropertiesService.getScriptProperties().deleteProperty('sess_' + payload.token);
      }
      return jsonResponse({ success: true });
    }

    // בדיקת הרשאה לכל שאר הפעולות
    if (!isValidSessionToken(payload.token)) {
      return jsonResponse({ success: false, unauthorized: true, error: 'פג תוקף ההתחברות. אנא התחבר מחדש.' });
    }

    // 3. שליפת כל הנתונים
    if (action === 'fetchData') {
      return jsonResponse({
        success: true,
        lending: getSheetData(ss.getSheetByName(SHEET_LENDING)),
        vouchers: getSheetData(ss.getSheetByName(SHEET_VOUCHERS))
      });
    }

    // 4. סנכרון השאלות
    if (action === 'syncLending') {
      var item = payload.item;
      var op = payload.op;
      var sheet = ss.getSheetByName(SHEET_LENDING);

      if (op === 'add') {
        var nextRow = sheet.getLastRow() + 1;
        writeRowByHeaders(sheet, nextRow, item, ['id', 'phone']);
      } else if (op === 'delete') {
        var delRow = findRowById(sheet, item.id);
        if (delRow !== -1) {
          sheet.deleteRow(delRow);
        }
      } else {
        var editRow = findRowById(sheet, item.id);
        if (editRow !== -1) {
          writeRowByHeaders(sheet, editRow, item, ['id', 'phone']);
        }
      }
      return jsonResponse({ success: true });
    }

    // 5. סנכרון שוברים
    if (action === 'syncVoucher') {
      var item = payload.item;
      var op = payload.op;
      var sheet = ss.getSheetByName(SHEET_VOUCHERS);

      if (op === 'add') {
        var nextRow = sheet.getLastRow() + 1;
        writeRowByHeaders(sheet, nextRow, item, ['id', 'code', 'cvv', 'cardExpiry']);
      } else if (op === 'delete') {
        var delRow = findRowById(sheet, item.id);
        if (delRow !== -1) {
          sheet.deleteRow(delRow);
        }
      } else {
        var editRow = findRowById(sheet, item.id);
        if (editRow !== -1) {
          writeRowByHeaders(sheet, editRow, item, ['id', 'code', 'cvv', 'cardExpiry']);
        }
      }
      return jsonResponse({ success: true });
    }

    return jsonResponse({ success: false, error: 'פעולה לא מוכרת' });

  } catch (error) {
    return jsonResponse({ success: false, error: error.toString() });
  }
}
