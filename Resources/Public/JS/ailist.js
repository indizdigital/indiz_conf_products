/* AI product list (EXT:products, Product->aiList): search, filter, sort, table/grid view, expandable rows */
(function () {
    'use strict';

    // "128k" -> 128000, "0.0200" -> 0.02, "1'000" -> 1000; empty/unparseable -> NaN
    function parseNum(value) {
        var s = String(value || '').trim().toLowerCase().replace(/['\s]/g, '').replace(',', '.');
        var m = s.match(/^(\d+(?:\.\d+)?)([km]?)/);
        if (!m) return NaN;
        var n = parseFloat(m[1]);
        if (m[2] === 'k') n *= 1e3;
        if (m[2] === 'm') n *= 1e6;
        return n;
    }

    function containsId(list, id) {
        return !id || (' ' + (list || '') + ' ').indexOf(' ' + id + ' ') !== -1;
    }

    function toArray(nodes) {
        return Array.prototype.slice.call(nodes);
    }

    function press(buttons, active) {
        buttons.forEach(function (b) {
            b.setAttribute('aria-pressed', b === active ? 'true' : 'false');
        });
    }

    function init(root) {
        var rowBox = root.querySelector('[data-items]');
        var cardBox = root.querySelector('[data-cards]');
        var rows = toArray(root.querySelectorAll('[data-item]'));
        var cards = toArray(root.querySelectorAll('[data-card]'));
        var count = root.querySelector('[data-count]');
        var empty = root.querySelector('[data-empty]');
        var search = root.querySelector('[data-search]');
        var azLabel = root.querySelector('[data-sort-az-label]');
        var categoryButtons = toArray(root.querySelectorAll('[data-filter-category]'));
        var capabilityButtons = toArray(root.querySelectorAll('[data-filter-capability]'));
        var viewButtons = toArray(root.querySelectorAll('[data-view-switch]'));
        var sortButtons = toArray(root.querySelectorAll('[data-sort]'));

        var firstCategory = categoryButtons[0] || null;
        var state = {
            category: firstCategory ? firstCategory.getAttribute('data-filter-category') : '',
            capability: '',
            query: '',
            sort: 'name',
            dir: 1
        };

        function matches(el) {
            var haystack = (el.getAttribute('data-search') || '').toLowerCase();
            return containsId(el.getAttribute('data-categories'), state.category)
                && containsId(el.getAttribute('data-capabilities'), state.capability)
                && (!state.query || haystack.indexOf(state.query) !== -1);
        }

        function filter() {
            var visible = 0;
            rows.forEach(function (row) {
                var show = matches(row);
                row.hidden = !show;
                if (show) visible++;
            });
            cards.forEach(function (card) {
                card.hidden = !matches(card);
            });
            if (count) count.textContent = visible;
            if (empty) empty.hidden = visible > 0;
        }

        function compare(a, b) {
            var key = state.sort;
            if (key === 'name') {
                return state.dir * a.getAttribute('data-name').localeCompare(b.getAttribute('data-name'), 'de', { numeric: true, sensitivity: 'base' });
            }
            var x = parseNum(a.getAttribute('data-' + key));
            var y = parseNum(b.getAttribute('data-' + key));
            if (isNaN(x) && isNaN(y)) return 0;
            if (isNaN(x)) return 1; // rows without a value ("auf Anfrage") always go last
            if (isNaN(y)) return -1;
            return state.dir * (x - y);
        }

        function sort() {
            rows.slice().sort(compare).forEach(function (el) { rowBox.appendChild(el); });
            if (cardBox) cards.slice().sort(compare).forEach(function (el) { cardBox.appendChild(el); });

            sortButtons.forEach(function (b) {
                var active = b.getAttribute('data-sort') === state.sort;
                var arrow = b.querySelector('[data-sort-arrow]');
                if (arrow) arrow.textContent = active ? (state.dir === 1 ? '↑' : '↓') : '↕';
                b.parentElement.setAttribute('aria-sort', active ? (state.dir === 1 ? 'ascending' : 'descending') : 'none');
            });
            if (azLabel) azLabel.textContent = state.sort === 'name' && state.dir === -1 ? 'Z–A' : 'A–Z';
        }

        function setView(view) {
            root.setAttribute('data-view', view);
            viewButtons.forEach(function (b) {
                b.setAttribute('aria-pressed', b.getAttribute('data-view-switch') === view ? 'true' : 'false');
            });
        }

        function toggleRow(row, open) {
            var button = row.querySelector('[data-toggle]');
            var details = document.getElementById(button.getAttribute('aria-controls'));
            if (typeof open !== 'boolean') open = button.getAttribute('aria-expanded') !== 'true';
            button.setAttribute('aria-expanded', open ? 'true' : 'false');
            if (details) details.hidden = !open;
        }

        categoryButtons.forEach(function (button) {
            button.addEventListener('click', function () {
                press(categoryButtons, button);
                state.category = button.getAttribute('data-filter-category');
                filter();
            });
        });

        capabilityButtons.forEach(function (button) {
            button.addEventListener('click', function () {
                press(capabilityButtons, button);
                state.capability = button.getAttribute('data-filter-capability');
                filter();
            });
        });

        if (search) {
            search.addEventListener('input', function () {
                state.query = search.value.trim().toLowerCase();
                filter();
            });
        }

        sortButtons.forEach(function (button) {
            button.addEventListener('click', function () {
                var key = button.getAttribute('data-sort');
                state.dir = state.sort === key ? -state.dir : 1;
                state.sort = key;
                sort();
            });
        });

        var az = root.querySelector('[data-sort-az]');
        if (az) {
            az.addEventListener('click', function () {
                state.dir = state.sort === 'name' ? -state.dir : 1;
                state.sort = 'name';
                sort();
            });
        }

        var reset = root.querySelector('[data-reset]');
        if (reset) {
            reset.addEventListener('click', function () {
                if (search) search.value = '';
                state.query = '';
                state.capability = '';
                if (capabilityButtons.length) press(capabilityButtons, capabilityButtons[0]);
                state.category = firstCategory ? firstCategory.getAttribute('data-filter-category') : '';
                if (firstCategory) press(categoryButtons, firstCategory);
                filter();
            });
        }

        viewButtons.forEach(function (button) {
            button.addEventListener('click', function () {
                setView(button.getAttribute('data-view-switch'));
            });
        });

        // Grid card -> open the same model in the table view
        cards.forEach(function (card) {
            card.addEventListener('click', function () {
                var row = rowBox.querySelector('[data-item][data-uid="' + card.getAttribute('data-uid') + '"]');
                setView('table');
                if (!row) return;
                toggleRow(row, true);
                row.scrollIntoView({ behavior: 'smooth', block: 'center' });
            });
        });

        rows.forEach(function (row) {
            row.querySelector('[data-toggle]').addEventListener('click', function () {
                toggleRow(row);
            });
        });

        filter();
        initForm(root);
    }

    // "Beratung und Test" form: open/close, model name, validation hints
    function initForm(root) {
        var section = root.querySelector('[data-form]');
        if (!section) return;
        var form = section.querySelector('form');

        function open(model) {
            section.hidden = false;
            if (form) {
                var input = form.querySelector('#ai-form-model');
                var line = form.querySelector('[data-form-model-line]');
                var name = form.querySelector('[data-form-model-name]');
                if (input) input.value = model || '';
                if (name) name.textContent = model || '';
                if (line) line.hidden = !model;
            }
            section.scrollIntoView({ behavior: 'smooth', block: 'start' });
            var first = form && form.querySelector('#ai-form-vorname');
            if (first) setTimeout(function () { first.focus({ preventScroll: true }); }, 400);
        }

        root.addEventListener('click', function (event) {
            var opener = event.target.closest('[data-open-form]');
            if (opener && root.contains(opener)) {
                open(opener.getAttribute('data-model'));
                return;
            }
            if (event.target.closest('[data-close-form]')) {
                section.hidden = true;
            }
        });

        if (!form) return;

        var date = form.querySelector('#ai-form-datum');
        var dateError = form.querySelector('[data-form-date-error]');
        var tel = form.querySelector('#ai-form-telefon');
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

    function boot() {
        document.querySelectorAll('[data-ai-list]').forEach(init);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
