class WorkdayAdapter {
    constructor() {
        this.name = 'Workday Adapter';
    }

    match(url) {
        return url.includes('.myworkdayjobs.com');
    }

    async scan() {
        return window.WorkdayFormScanner ? window.WorkdayFormScanner.scan() : [];
    }

    async fill(mappings) {
        if (!window.WorkdayFieldFiller) {
            throw new Error('Workday filler not loaded');
        }
        return window.WorkdayFieldFiller.fillAll(mappings, { delayMs: 100 });
    }

    async clickNext() {
        return window.WorkdayNavigator ? window.WorkdayNavigator.clickNext() : { ok: false };
    }
}

window.WorkdayAdapter = WorkdayAdapter;
