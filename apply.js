// "Next: fill out your hospital's application": the last step of the Hospital bill tab.
// 501(r) itself isn't a form: every nonprofit hospital has its own financial assistance application, and must post it
// online and give free paper copies (IRS). This takes people straight to their hospital's form (HOSPITAL_APPS, checked
// links), lays out their answers field by field to copy onto it, and says how to turn it in.

var ApplyStep = (function () {
  var IRS = "https://www.irs.gov/charities-non-profits/financial-assistance-policies-faps";
  var INCOME_KIND = { wages: "Job (pay stubs)", self: "Self-employed", benefits: "Benefits (SS, unemployment)", other: "Other" };
  var FREQ = { weekly: "per week", biweekly: "every 2 weeks", semimonthly: "twice a month", monthly: "per month", annual: "per year" };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  // First real phone number in text like "314-362-8400 or 855-362-8400" or "1-877-HHC-Bill (877-442-2455)".
  function dial(p) { var m = String(p).match(/(?:1[- ])?\(?\d{3}\)?[ .-]?\d{3}[ .-]\d{4}/); return m ? m[0].replace(/[^0-9]/g, "") : String(p).replace(/[^0-9]/g, ""); }
  function money(n) { return "$" + Math.round(+n || 0).toLocaleString(); }

  // Where to get the form: the checked application link, or the best fallback we have.
  function source(answers, result) {
    var K = result.policy && result.policy.known, app = K && typeof HOSPITAL_APPS !== "undefined" ? HOSPITAL_APPS[K.id] : null;
    var name = answers.hospitalName || (K && K.system) || "your hospital";
    return {
      name: name, system: K ? K.system.replace(/\s*\([^)]*\)/g, "") : null, app: app && app.applicationUrl && app.verified ? app : null, partial: app,
      page: K && K.applyUrl, phone: (app && app.phone) || (K && K.applyPhone) || null,
      search: "https://www.google.com/search?q=" + encodeURIComponent('"' + name + '" financial assistance application')
    };
  }

  // The hospital whose application the "near you" button opens: the hospital the person picked from the list, or else
  // the nonprofit community hospital closest to their ZIP code (CMS hospital ZIPs + Census ZIP centers).
  var NEAR_ME = "https://www.google.com/search?q=" + encodeURIComponent("community hospital financial assistance application near me");
  function miles(p, q) {
    var r = Math.PI / 180, dLat = (q[0] - p[0]) * r, dLon = (q[1] - p[1]) * r;
    var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(p[0] * r) * Math.cos(q[0] * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 3959 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  }
  function nearData() { return typeof HOSPITALS !== "undefined" && typeof HOSPITAL_ZIPS !== "undefined" && typeof ZIP_CENTROIDS !== "undefined"; }
  function nearest(zip) {
    var here = ZIP_CENTROIDS[String(zip || "").replace(/\D/g, "").slice(0, 5)];
    if (!here) return null;
    var best = null;
    // Nonprofit acute-care or critical-access hospitals first (501(r) applies); public hospitals only if none are found.
    [["np"], ["np", "gov"]].some(function (codes) {
      HOSPITALS.forEach(function (h) {
        var z = HOSPITAL_ZIPS[h[4]], c = z && ZIP_CENTROIDS[z[0]];
        if (!c || codes.indexOf(h[3]) < 0 || (z[1] !== "acute" && z[1] !== "cah") || HospitalSearch.describe(h).formType !== (h[3] === "np" ? "nonprofit" : "government")) return;
        var d = miles(here, c);
        if (!best || d < best.miles) best = { h: h, miles: d };
      });
      return best;
    });
    return best;
  }
  function hospitalLink(h) {
    var P = typeof HOSPITAL_POLICIES !== "undefined" ? HOSPITAL_POLICIES : null, pids = P && P.byCcn[h[4]] || [];
    for (var i = 0; i < pids.length; i++) {
      var app = typeof HOSPITAL_APPS !== "undefined" ? HOSPITAL_APPS[pids[i]] : null;
      if (app && app.verified && app.applicationUrl) return { url: app.format === "online" ? app.onlineUrl || app.applicationUrl : app.applicationUrl, kind: "application" };
    }
    for (var j = 0; j < pids.length; j++) if (P.policies[pids[j]].applyUrl) return { url: P.policies[pids[j]].applyUrl, kind: "page" };
    return { url: "https://www.google.com/search?q=" + encodeURIComponent('"' + h[0] + '" ' + h[1] + " " + h[2] + " financial assistance application"), kind: "search" };
  }
  function nameSearch(name, a) {
    return "https://www.google.com/search?q=" + encodeURIComponent('"' + name + '" ' + (a.state || "") + " financial assistance application");
  }
  // A hospital typed but not picked from the list: the closest real match (exact-word matches only, no typo guesses),
  // nearest the user's ZIP if we have it, otherwise in their state.
  function typedHospital(a) {
    var hits = HospitalSearch.search(a.hospitalName, 8).filter(function (x) { return x.score < 3; }).map(function (x) { return x.h; });
    if (!hits.length) return null;
    var here = ZIP_CENTROIDS[String(a.zip || "").replace(/\D/g, "").slice(0, 5)];
    if (here) {
      var withD = hits.map(function (h) { var z = HOSPITAL_ZIPS[h[4]], c = z && ZIP_CENTROIDS[z[0]]; return { h: h, d: c ? miles(here, c) : 1e9 }; });
      return withD.sort(function (x, y) { return x.d - y.d; })[0].h;
    }
    return hits.filter(function (h) { return h[2] === a.state; })[0] || hits[0];
  }
  // The button's label: the hospital the person entered, or the community hospital near them.
  function label(a) {
    return a.hospitalName ? "Click here to get " + a.hospitalName + "'s financial assistance application" : "Click here to get the financial assistance application for the hospital near you";
  }
  // { url, note } for the button. Order: the hospital picked from the list, then the hospital they typed,
  // then (no hospital entered) the nonprofit hospital nearest their ZIP, then a "near me" search.
  function localTarget(a) {
    if (!nearData()) return { url: a.hospitalName ? nameSearch(a.hospitalName, a) : NEAR_ME, note: "" };
    var pick = a.hospCcn ? HOSPITALS.filter(function (h) { return h[4] === a.hospCcn; })[0] : a.hospitalName ? typedHospital(a) : null;
    if (!pick && a.hospitalName) return { url: nameSearch(a.hospitalName, a), note: "We couldn't find \"" + a.hospitalName + "\" in the national hospital list, so the button searches for its application. Check the spelling, or pick your hospital from the list in step 1." };
    var n = pick ? { h: pick } : nearest(a.zip);
    if (!n) return { url: NEAR_ME, note: a.zip ? "We couldn't find ZIP code " + a.zip + ". The button searches for hospitals near you instead." : "Add your ZIP code in step 1 and this button goes straight to the hospital nearest you." };
    var l = hospitalLink(n.h), where = n.h[0] + " (" + n.h[1] + ", " + n.h[2] + ")";
    var what = l.kind === "application" ? "opens its financial assistance application" : l.kind === "page" ? "opens its financial assistance page, where the application is posted" : "searches for its application";
    return { url: l.url, note: (pick ? "Your hospital: " : "Nearest nonprofit community hospital to ZIP " + a.zip + ": ") + where + (n.miles != null ? ", about " + Math.max(1, Math.round(n.miles)) + (Math.round(n.miles) > 1 ? " miles" : " mile") + " away" : "") + ". The button " + what + "." };
  }

  // The answers most applications ask for, in the order forms usually ask.
  function fields(a, r) {
    var out = [
      ["Patient name", a.name || ""], ["Phone or email", a.contact || ""], ["Hospital", a.hospitalName || ""],
      ["Account number (on your bill)", a.account || ""],
      a.timing === "before" ? ["Date of scheduled care", a.scheduledDate || ""] : ["Date of first bill", a.firstBillDate || ""],
      ["Amount billed", a.billAmount ? money(a.billAmount) : ""], ["State you live in", a.state || ""],
      ["People in your household", a.householdSize || ""],
      ["Household income per year (before taxes)", money(r.income)], ["Household income per month (before taxes)", money(r.income / 12)],
      ["Health insurance", { none: "None (uninsured)", private: "Private / job", medicare: "Medicare", medicaid: "Medicaid" }[a.insurance] || ""]
    ];
    (a.incomeSources || []).forEach(function (s, i) { out.push(["Income source " + (i + 1), (INCOME_KIND[s.kind] || s.kind) + ": " + money(s.amount) + " " + (FREQ[s.freq] || s.freq)]); });
    return out;
  }

  function html(a, r) {
    var src = source(a, r), app = src.app, sub = app ? app.submit || {} : {};
    var getForm = app
      ? "<div class='row-actions'>" +
          (app.format !== "online" ? "<a class='primary btn-link' href='" + esc(app.applicationUrl) + "' target='_blank' rel='noopener'>Open " + esc(src.system || src.name) + "'s application</a>" : "") +
          (app.onlineUrl || app.format === "online" ? "<a class='primary btn-link' href='" + esc(app.onlineUrl || app.applicationUrl) + "' target='_blank' rel='noopener'>Apply online</a>" : "") +
          (app.spanishUrl ? "<a class='ghost btn-link' href='" + esc(app.spanishUrl) + "' target='_blank' rel='noopener'>Solicitud en español</a>" : "") +
        "</div><p class='hint'><span>Official form from the hospital's own website, link checked " + esc(app.checked) + ".</span> " + (app.tip ? "<span>" + esc(app.tip) + "</span>" : "") + "</p>"
      : "<p>" + (src.page ? "Here is " + esc(src.system || src.name) + "'s financial assistance page. The application is posted there." : (r.coverage && r.coverage.status === "no" ? "Ask the billing office for their financial assistance (charity care) application. Many hospitals have one even when federal 501(r) rules don't apply." : "Every nonprofit hospital must post its application on its website and give you a free paper copy.")) + "</p>" +
        "<div class='row-actions'>" + (src.page ? "<a class='primary btn-link' href='" + esc(src.page) + "' target='_blank' rel='noopener'>Open the hospital's financial assistance page</a>" : "") +
        "<a class='ghost btn-link' id='applyNear' href='" + esc(localTarget(a).url) + "' target='_blank' rel='noopener'>" + esc(label(a)) + "</a></div>" +
        "<p class='hint' id='applyNearNote'>" + esc(localTarget(a).note) + "</p>" +
        "<p class='hint'>The IRS says nonprofit hospitals must make the FAP application form \"widely available on a Web site\" and give \"paper copies... upon request and without charge.\" <a href='" + IRS + "' target='_blank' rel='noopener'>IRS</a></p>";
    if (!app && src.partial && src.partial.tip) getForm += "<p class='hint'>" + esc(src.partial.tip) + "</p>";
    var call = src.phone ? "<p>Or call billing and ask for the financial assistance application: <a href='tel:" + esc(dial(src.phone)) + "'>" + esc(String(src.phone).replace(/ or /g, " / ")) + "</a></p>" : "<p>Or ask for a paper copy at the hospital's registration desk or billing office. It's free.</p>";
    var turnIn = [sub.online || app && app.format === "online" ? "Online, through the hospital's application page" : "",
      sub.mail ? "By mail: " + sub.mail : "", sub.fax ? "By fax: " + sub.fax : "", sub.email ? "By email: " + sub.email : "", sub.inPerson ? (typeof I18N === "undefined" || I18N.lang === "en" ? "In person: " + sub.inPerson : "In person: at the hospital's billing or financial counseling office. Call first to ask where.") : ""].filter(Boolean);
    var rows = fields(a, r);
    var dl = r.deadlines;
    return "<div class='card apply-step'>" +
      "<h2>Next: fill out " + esc(src.name) + "'s application</h2>" +
      "<p class='hint'>501(r) is the law. The form you fill out is your hospital's own financial assistance application. Here's how to get it and fill it out.</p>" +
      "<h3>1. Get the form</h3>" + getForm + call +
      "<h3>2. Fill it out with your answers</h3><p class='hint'>Copy these onto the form. Use the same numbers you entered here.</p>" +
      "<table class='apply-fields'>" + rows.map(function (f, i) {
        return "<tr><td>" + esc(f[0]) + "</td><td>" + (f[1] ? esc(f[1]) + " <button type='button' class='ghost copy-btn' data-copy='" + i + "'>Copy</button>" : "<span class='hint'>add this on the form</span>") + "</td></tr>";
      }).join("") + "</table>" +
      "<h3>3. Attach these documents</h3><div class='checklist'>" + (r.documents || []).map(function (d) { return "<label><input type='checkbox'> " + esc(d) + "</label>"; }).join("") + "</div>" +
      "<h3>4. Turn it in</h3>" +
      (turnIn.length ? "<ul class='list'>" + turnIn.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>" : "<p>Send it the way the form says, or hand it in at the hospital's billing or financial counseling office.</p>") +
      "<ul class='list'><li>Keep a copy of everything you send.</li><li>Ask for a receipt, or write down the date and who you gave it to.</li>" +
      (dl ? "<li>Turn it in by " + esc(dl.applyBy) + ". Once your application is complete, the hospital must pause collection actions while it decides.</li>" : "") +
      "<li>If you don't hear back in 2 weeks, call billing and ask about your application.</li></ul>" +
      "<div class='row-actions'><button type='button' class='ghost' id='applyPrint'>Print my answers</button>" + (typeof planButton === "function" ? planButton("planApply") : "") + "</div>" +
      "</div>";
  }

  function wire(root, a, r) {
    var rows = fields(a, r), src = source(a, r);
    // Point the "near you" button at the right hospital once the hospital list and ZIP centers have loaded.
    var near = root.querySelector("#applyNear");
    if (near && (a.zip || a.hospCcn || a.hospitalName) && window.loadNearbyData) loadNearbyData().then(function () {
      var t = localTarget(a), note = root.querySelector("#applyNearNote");
      near.href = t.url; if (note) note.textContent = t.note;
    }, function () {});
    root.querySelectorAll(".copy-btn").forEach(function (b) {
      b.onclick = function () {
        var v = String(rows[+b.dataset.copy][1]);
        var done = function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy"; }, 1500); };
        if (navigator.clipboard) navigator.clipboard.writeText(v).then(done, done); else done();
      };
    });
    var pr = root.querySelector("#applyPrint");
    if (pr) pr.onclick = function () {
      var w = window.open("", "_blank"); if (!w) return;
      var T = function (t) { var x = typeof I18N !== "undefined" && I18N.lang !== "en" ? I18N.tr(String(t)) : null; return x == null ? String(t) : x; };
      w.document.write("<html lang='" + (typeof I18N !== "undefined" ? I18N.lang : "en") + "'><title>" + esc(T("My answers for " + src.name)) + "</title><body style='font:15px/1.5 Georgia,serif;max-width:680px;margin:30px auto'><h2>" + esc(T("My answers for " + src.name + "'s financial assistance application")) + "</h2><table cellpadding='6' border='1' style='border-collapse:collapse;width:100%'>" +
        rows.map(function (f) { return "<tr><td>" + esc(T(f[0])) + "</td><td>" + esc(f[1] ? T(f[1]) : "") + "</td></tr>"; }).join("") + "</table><h3>" + esc(T("Documents to attach")) + "</h3><ul>" +
        (r.documents || []).map(function (d) { return "<li>&#9744; " + esc(T(d)) + "</li>"; }).join("") + "</ul></body></html>");
      w.document.close(); w.print();
    };
    if (typeof wirePlanButton === "function") wirePlanButton("planApply", function () {
      var app = src.app, links = [];
      if (app) { if (app.applicationUrl) links.push({ label: "Application form", url: app.applicationUrl }); if (app.onlineUrl) links.push({ label: "Apply online", url: app.onlineUrl }); }
      else if (src.page) links.push({ label: "Hospital's financial assistance page", url: src.page });
      return { kind: "Hospital bill", title: "Apply for financial assistance: " + src.name, summary: "Fill out the hospital's own application and turn it in.",
        steps: ["Get the application form" + (src.phone ? " (or call " + src.phone + ")" : ""), "Fill it out with your answers", "Attach the documents below", "Turn it in and keep a copy", "Call if you don't hear back in 2 weeks"],
        deadlines: r.deadlines ? [{ label: "Turn in the application by", date: r.deadlines.applyBy }] : [], docs: r.documents || [], links: links };
    });
  }
  return { html: html, wire: wire, source: source, fields: fields, dial: dial, nearest: nearest, localTarget: localTarget, label: label };
})();
