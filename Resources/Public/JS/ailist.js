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
        var capabilityButtons = toArray(root.querySelectorAll('[data-filter-capability]'));
        var viewButtons = toArray(root.querySelectorAll('[data-view-switch]'));
        var sortButtons = toArray(root.querySelectorAll('[data-sort]'));

        // Model type filter (capabilities field): the first pill is active on load and after a reset
        var firstCapability = capabilityButtons[0] || null;
        var state = {
            capability: firstCapability ? firstCapability.getAttribute('data-filter-capability') : '',
            query: '',
            sort: 'name',
            dir: 1
        };

        function matches(el) {
            var haystack = (el.getAttribute('data-search') || '').toLowerCase();
            return containsId(el.getAttribute('data-capabilities'), state.capability)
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
                state.capability = firstCapability ? firstCapability.getAttribute('data-filter-capability') : '';
                if (firstCapability) press(capabilityButtons, firstCapability);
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
