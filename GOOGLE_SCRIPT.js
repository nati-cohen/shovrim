const SHEET_LENDING = "נתונים";
const SHEET_VOUCHERS = "שוברים";
const SHEET_USERS = "מורשי כניסה";

function setupInitialEnvironment(ss) {
  var lendingSheet = ss.getSheetByName(SHEET_LENDING);
  if (!lendingSheet) { 
    lendingSheet = ss.insertSheet(SHEET_LENDING); 
    lendingSheet.appendRow(['id', 'itemName', 'person', 'date', 'status', 'phone']); 
  } else {
    var headers = lendingSheet.getRange(1, 1, 1, Math.max(1, lendingSheet.getLastColumn())).getValues()[0];
    if (headers.indexOf('phone') === -1) {
      lendingSheet.getRange(1, headers.length + 1).setValue('phone');
    }
  }
  
  var vouchersSheet = ss.getSheetByName(SHEET_VOUCHERS);
  if (!vouchersSheet) { 
    vouchersSheet = ss.insertSheet(SHEET_VOUCHERS); 
    vouchersSheet.appendRow(['id', 'name', 'expiry', 'balance', 'link', 'status', 'code', 'stores']); 
  } else {
    var headers = vouchersSheet.getRange(1, 1, 1, Math.max(1, vouchersSheet.getLastColumn())).getValues()[0];
    if (headers.indexOf('code') === -1) {
      vouchersSheet.getRange(1, headers.length + 1).setValue('code');
      headers.push('code');
    }
    if (headers.indexOf('stores') === -1) {
      vouchersSheet.getRange(1, headers.length + 1).setValue('stores');
      headers.push('stores');
    }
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
        obj[headers[j]] = String(row[j] || "");
      }
      items.push(obj);
    }
  }
  return items;
}

function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);
    var action = payload.action;
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    setupInitialEnvironment(ss);
    
    // 1. קבלת קוד אימות למייל
    if (action === 'requestOTP') {
       var email = payload.email.toLowerCase().trim();
       var usersSheet = ss.getSheetByName(SHEET_USERS);
       var data = usersSheet.getDataRange().getValues();
       var isAuthorized = false;
       for (var i=1; i<data.length; i++) {
         if (data[i][0] && String(data[i][0]).toLowerCase().trim() === email) {
           isAuthorized = true; break;
         }
       }
       
       if (!isAuthorized) {
         return ContentService.createTextOutput(JSON.stringify({ success: false, error: 'כתובת המייל אינה מורשית. אנא הוסף אותה לגיליון "מורשי כניסה".' })).setMimeType(ContentService.MimeType.JSON);
       }
       
       var otp = Math.floor(100000 + Math.random() * 900000).toString();
       PropertiesService.getScriptProperties().setProperty('otp_' + email, otp);
       
       MailApp.sendEmail({
         to: email,
         subject: "קוד התחברות לאפליקציה",
         htmlBody: "<div dir='rtl'><h2>קוד ההתחברות שלך הוא:</h2><h1 style='color:#4f46e5; font-size: 32px;'>" + otp + "</h1><p>הקוד תקף לזמן מוגבל. אנא הזן אותו באפליקציה.</p></div>"
       });
       
       return ContentService.createTextOutput(JSON.stringify({ success: true })).setMimeType(ContentService.MimeType.JSON);
    }
    
    // 2. אימות הקוד
    if (action === 'verifyOTP') {
       var email = payload.email.toLowerCase().trim();
       var otp = payload.otp;
       var savedOtp = PropertiesService.getScriptProperties().getProperty('otp_' + email);
       
       if (savedOtp && savedOtp === otp) {
         PropertiesService.getScriptProperties().deleteProperty('otp_' + email);
         return ContentService.createTextOutput(JSON.stringify({ success: true })).setMimeType(ContentService.MimeType.JSON);
       } else {
         return ContentService.createTextOutput(JSON.stringify({ success: false, error: 'קוד שגוי או שפג תוקפו' })).setMimeType(ContentService.MimeType.JSON);
       }
    }

    // 3. שליפת כל הנתונים
    if (action === 'fetchData') {
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        lending: getSheetData(ss.getSheetByName(SHEET_LENDING)),
        vouchers: getSheetData(ss.getSheetByName(SHEET_VOUCHERS))
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 4. סנכרון השאלות
    if (action === 'syncLending') {
       var item = payload.item;
       var op = payload.op; 
       var sheet = ss.getSheetByName(SHEET_LENDING);
       
       if (op === 'add') {
         sheet.appendRow([item.id, item.itemName, item.person, item.date, item.status, item.phone || ""]);
       } else {
         var data = sheet.getDataRange().getValues();
         for (var i = 1; i < data.length; i++) {
           if (String(data[i][0]) === String(item.id)) {
             sheet.getRange(i + 1, 1, 1, 6).setValues([[item.id, item.itemName, item.person, item.date, item.status, item.phone || ""]]);
             break;
           }
         }
       }
       return ContentService.createTextOutput(JSON.stringify({ success: true })).setMimeType(ContentService.MimeType.JSON);
    }

    // 5. סנכרון שוברים
    if (action === 'syncVoucher') {
       var item = payload.item;
       var op = payload.op; 
       var sheet = ss.getSheetByName(SHEET_VOUCHERS);
       
       if (op === 'add') {
         sheet.appendRow([item.id, item.name, item.expiry, item.balance, item.link, item.status, item.code || "", item.stores || ""]);
       } else if (op === 'delete') {
         var data = sheet.getDataRange().getValues();
         for (var i = 1; i < data.length; i++) {
           if (String(data[i][0]) === String(item.id)) {
             sheet.deleteRow(i + 1);
             break;
           }
         }
       } else {
         var data = sheet.getDataRange().getValues();
         for (var i = 1; i < data.length; i++) {
           if (String(data[i][0]) === String(item.id)) {
             sheet.getRange(i + 1, 1, 1, 8).setValues([[item.id, item.name, item.expiry, item.balance, item.link, item.status, item.code || "", item.stores || ""]]);
             break;
           }
         }
       }
       return ContentService.createTextOutput(JSON.stringify({ success: true })).setMimeType(ContentService.MimeType.JSON);
    }
    
  } catch (error) {
    return ContentService.createTextOutput(JSON.stringify({ success: false, error: error.toString() })).setMimeType(ContentService.MimeType.JSON);
  }
}
