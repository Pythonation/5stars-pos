import asyncio
from playwright import async_api
from playwright.async_api import expect

async def run_test():
    pw = None
    browser = None
    context = None

    try:
        # Start a Playwright session in asynchronous mode
        pw = await async_api.async_playwright().start()

        # Launch a Chromium browser in headless mode with custom arguments
        browser = await pw.chromium.launch(
            headless=True,
            args=[
                "--window-size=1280,720",         # Set the browser window size
                "--disable-dev-shm-usage",        # Avoid using /dev/shm which can cause issues in containers
                "--ipc=host",                     # Use host-level IPC for better stability
                "--single-process"                # Run the browser in a single process mode
            ],
        )

        # Create a new browser context (like an incognito window)
        context = await browser.new_context()
        context.set_default_timeout(5000)

        # Open a new page in the browser context
        page = await context.new_page()

        # Interact with the page elements to simulate user flow
        # -> Navigate to http://localhost:3000
        await page.goto("http://localhost:3000", wait_until="commit", timeout=10000)
        
        # -> Fill the username and password fields (indexes 10 and 11) with the provided credentials and click the login button (index 72).
        frame = context.pages[-1]
        # Input text
        elem = frame.locator('xpath=/html/body/div/div/form/div/input').nth(0)
        await page.wait_for_timeout(3000); await elem.fill('admin')
        
        frame = context.pages[-1]
        # Input text
        elem = frame.locator('xpath=/html/body/div/div/form/div[2]/input').nth(0)
        await page.wait_for_timeout(3000); await elem.fill('admin')
        
        frame = context.pages[-1]
        # Click element
        elem = frame.locator('xpath=/html/body/div/div/form/button').nth(0)
        await page.wait_for_timeout(3000); await elem.click(timeout=5000)
        
        # -> Click the notifications button (index 308) to open notifications and reveal any low-stock alert, then verify the alert and low-stock items list.
        frame = context.pages[-1]
        # Click element
        elem = frame.locator('xpath=/html/body/div[2]/main/header/div[2]/div[2]/button').nth(0)
        await page.wait_for_timeout(3000); await elem.click(timeout=5000)
        
        # --> Assertions to verify final state
        frame = context.pages[-1]
        # Assert the low-stock alert (notification) button is visible
        elem = frame.locator('xpath=/html/body/div[2]/main/header/div[2]/div[2]/button').nth(0)
        assert await elem.is_visible(), "Low-stock alert button is not visible"
        
        # Verify the text "Low Stock" is visible (the page appears to show Arabic text for this feature).
        text_container = frame.locator('xpath=/html/body/div[2]/main/header/div[2]/div[2]').nth(0)
        text = (await text_container.inner_text()).strip()
        if "Low Stock" not in text:
            raise AssertionError(f"Expected text 'Low Stock' not found. Available text: {text}")
        
        # Verify the low-stock items list (dropdown content) is visible after opening the alert
        items_list = frame.locator('xpath=/html/body/div[2]/main/header/div[2]/div[2]/div/div/div').nth(0)
        assert await items_list.is_visible(), "Low-stock items list is not visible"
        
        # Verify the text "Stock" is visible inside the low-stock items list
        items_text = (await items_list.inner_text()).strip()
        if "Stock" not in items_text:
            raise AssertionError(f"Expected text 'Stock' not found in low-stock items list. Available text: {items_text}")
        
        await asyncio.sleep(5)

    finally:
        if context:
            await context.close()
        if browser:
            await browser.close()
        if pw:
            await pw.stop()

asyncio.run(run_test())
    