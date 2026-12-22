/* "Erstgespräch vereinbaren" form (EXT:products, Partials/ConsultingForm.html): open/close, model name, validation hints.
   Used by the AI list (Product->aiList) and the ndz/consultation content block (Product->consulting).
   A [data-open-form] button opens the form named by its aria-controls (default kontaktformular), a link to #<form id> opens
   that form (AI list: kontaktformular, ndz/consultation block: erstgespraech);
   data-model="…" fills the "Anfrage zu" line. */
(function () {
    'use strict';

    function toArray(nodes) {
        return Array.prototype.slice.call(nodes);
    }

    function initForm(section) {
        var form = section.querySelector('form');

        function setExpanded(open) {
            if (!section.id) return;
            toArray(document.querySelectorAll('[data-open-form][aria-controls="' + section.id + '"]')).forEach(function (b) {
                b.setAttribute('aria-expanded', open ? 'true' : 'false');
            });
        }

        function open(model) {
            section.hidden = false;
            setExpanded(true);
            if (form) {
                var input = document.getElementById(section.id + '-model');
                var line = form.querySelector('[data-form-model-line]');
                var name = form.querySelector('[data-form-model-name]');
                if (input) input.value = model || '';
                if (name) name.textContent = model || '';
                if (line) line.hidden = !model;
            }
            section.scrollIntoView({ behavior: 'smooth', block: 'start' });
            var first = document.getElementById(section.id + '-vorname');
            if (first) setTimeout(function () { first.focus({ preventScroll: true }); }, 400);
        }

        function close() {
            section.hidden = true;
            setExpanded(false);
        }

        section.addEventListener('ndz:open-form', function (event) {
            open(event.detail && event.detail.model);
        });
        section.addEventListener('click', function (event) {
            if (event.target.closest('[data-close-form]')) close();
        });
        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && !section.hidden && section.contains(document.activeElement)) close();
        });
        setExpanded(!section.hidden);

        if (!form) return;

        var date = document.getElementById(section.id + '-datum');
        var dateError = form.querySelector('[data-form-date-error]');
        var tel = document.getElementById(section.id + '-telefon');
        var telStar = form.querySelector('[data-form-tel-star]');
        var themen = toArray(form.querySelectorAll('[data-form-themen] input[type=checkbox]'));
        var themaError = form.querySelector('[data-form-thema-error]');
        var radios = toArray(form.querySelectorAll('input[type=radio][name$="[gespraech]"]'));

        // Earliest date: tomorrow
        if (date) {
            var t = new Date();
            t.setDate(t.getDate() + 1);
            date.min = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
        }

        function checkDate() {
            if (!date || !date.value) { if (dateError) dateError.hidden = true; if (date) date.setCustomValidity(''); return true; }
            var d = new Date(date.value + 'T12:00:00');
            var ok = date.value >= date.min && d.getDay() !== 0 && d.getDay() !== 6;
            date.setCustomValidity(ok ? '' : 'Bitte wählen Sie einen Werktag ab morgen.');
            if (dateError) dateError.hidden = ok;
            return ok;
        }

        function checkThemen() {
            var ok = themen.some(function (c) { return c.checked; });
            if (themaError) themaError.hidden = ok;
            return ok;
        }

        // Phone is required for "Rückruf"
        function updateTel() {
            var callback = radios.some(function (r) { return r.checked && r.value === 'Rückruf'; });
            if (tel) tel.required = callback;
            if (telStar) telStar.hidden = !callback;
        }

        // "Noch offen" excludes the other topics
        themen.forEach(function (box) {
            box.addEventListener('change', function () {
                if (box.checked && box.value === 'Noch offen') {
                    themen.forEach(function (c) { if (c !== box) c.checked = false; });
                } else if (box.checked) {
                    themen.forEach(function (c) { if (c.value === 'Noch offen') c.checked = false; });
                }
                checkThemen();
            });
        });
        radios.forEach(function (r) { r.addEventListener('change', updateTel); });
        if (date) date.addEventListener('change', checkDate);
        updateTel();

        form.addEventListener('submit', function (event) {
            var ok = checkThemen() & checkDate();
            if (!ok || !form.checkValidity()) {
                event.preventDefault();
                form.reportValidity();
                if (!checkThemen()) themen[0] && themen[0].focus();
            }
        });
    }

    function sectionFor(opener) {
        var id = opener.getAttribute('aria-controls');
        if (!id) {
            var href = opener.getAttribute('href') || '';
            id = href.indexOf('#') !== -1 ? href.slice(href.indexOf('#') + 1) : '';
        }
        // A bare href="#" never opens a form; a [data-open-form] button without aria-controls opens the default one
        if (!id && !opener.hasAttribute('data-open-form')) return null;
        var section = document.getElementById(id || 'kontaktformular');
        return section && section.hasAttribute('data-form') ? section : null;
    }

    function openSection(section, model) {
        section.dispatchEvent(new CustomEvent('ndz:open-form', { detail: { model: model || '' } }));
    }

    // One listener for every opener on the page, wherever it sits:
    // [data-open-form] buttons and plain links to #kontaktformular (content blocks, carousel)
    document.addEventListener('click', function (event) {
        var opener = event.target.closest('[data-open-form], a[href*="#"]');
        if (!opener) return;
        // Plain links only when they point at a form on this page
        if (!opener.hasAttribute('data-open-form') && opener.pathname !== location.pathname) return;
        var section = sectionFor(opener);
        if (!section) return;
        event.preventDefault();
        openSection(section, opener.getAttribute('data-model'));
    });

    function boot() {
        document.querySelectorAll('[data-form]').forEach(initForm);
        // Arriving with #kontaktformular in the URL (link from another page) opens the form
        if (location.hash.length > 1) {
            var section = document.getElementById(location.hash.slice(1));
            if (section && section.hasAttribute('data-form') && section.hidden) openSection(section);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
