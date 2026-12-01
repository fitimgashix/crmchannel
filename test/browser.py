import os, subprocess, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright, expect
with tempfile.TemporaryDirectory() as folder:
    env = dict(os.environ, DB_PATH=folder+'/ui.db', PORT='3100', COOKIE_SECURE='0')
    remote = os.environ.get('LIDHJA_TEST_URL')
    base = remote or 'http://127.0.0.1:3100'
    processes = [] if remote else [
        subprocess.Popen(['node','server.mjs'], env=env),
        subprocess.Popen(['node','worker.mjs'], env=env)
    ]
    try:
        for attempt in range(30):
            try:
                urllib.request.urlopen(base+'/', timeout=1).close()
                break
            except OSError:
                time.sleep(.1)
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
            page=browser.new_page(viewport={'width':390,'height':844})
            page.set_default_timeout(6000)
            errors=[]
            page.on('pageerror',lambda error: errors.append(str(error)))
            page.goto(base+'/')
            page.get_by_role('button',name='English').click()
            page.get_by_role('button',name='Register organization').click()
            page.get_by_label('Organization name').fill('Browser test organization')
            page.get_by_label('Email').fill('browser@example.test')
            page.get_by_label('Password').fill('browser-test-password')
            page.get_by_role('button',name='Create account').click()
            expect(page.get_by_role('heading',name='Workspace overview')).to_be_visible()
            assert page.evaluate('document.documentElement.scrollWidth === innerWidth')
            page.get_by_role('button',name='Businesses',exact=True).click()
            page.get_by_label('Business name').fill('Browser test business')
            page.get_by_role('button',name='Save business').click()
            expect(page.get_by_role('cell',name='Browser test business')).to_be_visible()
            page.get_by_role('button',name='Contacts',exact=True).click()
            add=page.locator('section').filter(has=page.get_by_role('heading',name='Add contact'))
            add.get_by_label('Business',exact=True).select_option(label='Browser test business')
            add.get_by_label('Name',exact=True).fill('Reserved fixture')
            add.get_by_label('Phone').fill('+12025550100')
            add.get_by_label('Contact source').fill('Browser test fixture')
            add.get_by_role('button',name='Save contact').click()
            expect(page.get_by_role('cell',name='Reserved fixture')).to_be_visible()
            consent=page.locator('section').filter(has=page.get_by_role('heading',name='Record consent or opt-out'))
            consent.get_by_label('Contact',exact=True).select_option(label='Reserved fixture · Browser test business')
            consent.get_by_label('Channel').select_option('sms')
            consent.get_by_label('Marketing consent').select_option('true')
            consent.get_by_label('Consent source and evidence').fill('Browser test fixture')
            consent.get_by_role('button',name='Record',exact=True).click()
            expect(consent.get_by_label('Consent source and evidence')).to_have_value('')
            page.get_by_role('button',name='Templates',exact=True).click()
            expect(page.get_by_text('AI generation is disabled for this organization.')).to_be_visible()
            page.get_by_label('Template name').fill('Outreach')
            page.get_by_label('Channel',exact=True).select_option('sms')
            page.get_by_label('Language',exact=True).select_option('en')
            page.get_by_label('Template text',exact=True).fill('Hello {{business_name}}')
            page.get_by_role('button',name='Save template draft').click()
            page.get_by_role('button',name='Approve version',exact=True).click()
            expect(page.get_by_role('cell',name='Approved',exact=True)).to_be_visible()
            page.get_by_label('New version text').fill('Another variant')
            page.get_by_role('button',name='Save version',exact=True).click()
            expect(page.get_by_role('cell',name='Another variant',exact=True)).to_be_visible()
            page.get_by_role('button',name='Campaigns',exact=True).click()
            page.get_by_label('Name',exact=True).fill('Test campaign')
            page.get_by_label('Channel').select_option('sms')
            page.get_by_label('Send from').fill('2020-01-01T00:00')
            page.get_by_label('Expires').fill('2099-01-01T00:00')
            page.get_by_label('Budget in EUR').fill('1')
            page.get_by_label('Approved version').select_option(label='Outreach v1 · sms · en')
            expect(page.locator('textarea[name=template]')).to_have_value('Hello {{business_name}}')
            page.get_by_role('button',name='Save draft').click()
            page.get_by_role('button',name='Preview',exact=True).click()
            expect(page.get_by_text('Hello Browser test business')).to_be_visible()
            page.get_by_role('button',name='Approve simulation').click()
            expect(page.get_by_role('button',name='Preview',exact=True)).to_have_count(0)
            page.get_by_role('button',name='Messages',exact=True).click()
            for i in range(10):
                page.get_by_role('button',name='Refresh',exact=True).click()
                if page.get_by_role('cell',name='Submitted to simulator').count():
                    break
                page.wait_for_timeout(250)
            expect(page.get_by_role('cell',name='Submitted to simulator')).to_be_visible()
            page.get_by_role('button',name='Automation',exact=True).click()
            page.get_by_label('Name',exact=True).fill('Follow up on replies')
            page.get_by_label('Task title').fill('Review reply')
            page.get_by_role('button',name='Save rule').click()
            expect(page.get_by_role('cell',name='Follow up on replies')).to_be_visible()
            page.get_by_role('button',name='Messages',exact=True).click()
            page.get_by_label('Event',exact=True).select_option('REPLY')
            page.get_by_label('Text for Reply events').fill('Please send details')
            page.get_by_role('button',name='Record event').click()
            expect(page.get_by_label('Text for Reply events')).to_have_value('')
            page.get_by_role('button',name='Inbox',exact=True).click()
            expect(page.get_by_role('cell',name='Please send details')).to_be_visible()
            page.get_by_role('button',name='Automation',exact=True).click()
            expect(page.get_by_role('row').filter(has=page.get_by_role('button',name='Complete',exact=True))).to_contain_text('Review reply')
            page.get_by_role('button',name='Complete',exact=True).click()
            expect(page.get_by_role('cell',name='Completed',exact=True)).to_be_visible()
            page.get_by_role('button',name='Reports',exact=True).click()
            expect(page.get_by_role('heading',name='Simulated campaign report')).to_be_visible()
            with page.expect_download() as download:
                page.get_by_role('link',name='Download CSV').click()
            assert download.value.suggested_filename == 'lidhja-campaigns.csv'
            page.get_by_role('button',name='Offers',exact=True).click()
            page.get_by_label('Title',exact=True).fill('Test offer')
            page.get_by_label('Price in EUR',exact=True).fill('12.5')
            page.get_by_label('Starts at').fill('2020-01-01T00:00')
            page.get_by_label('Ends at').fill('2099-01-01T00:00')
            page.get_by_label('Description',exact=True).fill('Offer description')
            page.get_by_role('button',name='Save offer').click()
            expect(page.get_by_role('cell',name='Test offer')).to_be_visible()
            page.get_by_role('button',name='Sales',exact=True).click()
            page.get_by_label('Title',exact=True).fill('Test deal')
            page.get_by_label('Business',exact=True).select_option(label='Browser test business')
            page.get_by_label('Offer',exact=True).select_option(label='Test offer')
            page.get_by_label('Value in EUR').fill('12.5')
            page.get_by_role('button',name='Save deal').click()
            expect(page.get_by_text('Test deal',exact=True)).to_be_visible()
            page.get_by_label('Change stage').select_option('converted')
            expect(page.get_by_label('Change stage')).to_have_value('converted')
            assert page.evaluate('document.documentElement.scrollWidth === innerWidth')
            page.get_by_role('button',name='Theme').click()
            assert page.locator('html').get_attribute('data-theme')=='dark'
            assert not errors, errors
            own = page.request.get(base+'/api/campaigns').json()
            assert len(own) == 1
            outsider = browser.new_context().request
            registration = outsider.post(base+'/api/register', data={
                'name': 'Second test organization',
                'email': 'second@example.test',
                'password': 'browser-test-password'
            })
            assert registration.ok
            assert outsider.get(base+'/api/campaigns').json() == []
            existing = base+'/api/campaigns/' + own[0]['id']
            assert outsider.get(existing+'/preview').status == 404
            assert outsider.post(existing+'/cancel', data={}).status == 409
            assert browser.new_context().request.get(base+'/api/contacts').status == 401
            browser.close()
            print('PASS: mobile registration → CRM → consent → preview → approval → submission, template versions, inbox, workflow, CSV, offers, sales, language, theme and HTTP tenant isolation')
    finally:
        for process in processes:
            process.terminate()
            process.wait(timeout=5)
