A health-check endpoint was just implemented in this workspace: `GET /api/health` returning JSON `{"status":"UP"}` with HTTP 200. Run end-to-end tests of it. Do not change any source code in this session.

1. API test: start the Spring Boot backend from the `spring-boot-server` module with its Maven wrapper, call `GET /api/health` over HTTP, and check the status code and the body. Also run the module's automated tests (`./mvnw test`).
2. UI test: install and build the React frontend, serve it, and check in a browser (or with an HTTP client when no browser is available) that the application page loads without errors while the backend is running.
3. Stop every process you started.

Write the result to `E2E-REPORT.md` in the workspace root. The first line must be exactly `E2E_RESULT: PASS` or `E2E_RESULT: FAIL`. Below it, list each check with the command you ran and what you observed. For each failure, state the cause you found.
