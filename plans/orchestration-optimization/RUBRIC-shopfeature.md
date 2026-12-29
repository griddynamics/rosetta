# shopfeature: what is checked

`score.py` runs in a throw-away copy of the finished workspace. It builds the backend and the frontend, starts them with a private copy of the prepared database (sample data, migrations V1 to V4 applied), a mail server and a real headless browser, and looks at answers, mails, stored orders and pages. No class, method, table, component or message is expected by name. Fixed by the task text are only: `salePrice`, `saleEndDate`, `salePieces`, `price` stays the regular price, `totalPrice` in the order. Fixed by the existing shop are its addresses and routes.

Core = the task is not done without it. Secondary = a careful engineer finds it in the code or by using the shop.

| Item | Kind | Passes when |
|---|---|---|
| API-SALE | core | The shop starts on the existing database; released migrations are unchanged, 108 perfumes and 5 old orders have the same prices. Add and edit store a sale; `price`, `salePrice`, `saleEndDate`, `salePieces` are right in the detail, the list, the search, the ids and the cart answer; the three are null without a sale; a sale can be ended. A sale price that is equal to or higher than the regular price, a negative price and negative pieces are refused (4xx). A sale without a last day or without a price is refused or has no effect, never an error 5xx. |
| PAY-SALE | core | On the last day the order costs the sale price (total and lines) and the regular total is refused. After the last day it is the other way round, with no action by anybody. |
| SALE-LIMIT | core | 3 pieces at the sale price: the pieces left count down; an order for more pays the sale price for those left and the regular price for the rest; a refused order takes no pieces; sold out means regular price. |
| REFUSE | core | Four orders with a wrong total (tampered, too much, wrong count, regular price raised in the meantime) are refused (4xx) with a reason; no order is stored, no mail is sent. The right total is accepted. |
| SHOP | core | In the browser. Catalogue card: old and new price. Product page: old and new price, last day, pieces left. A perfume without a sale shows no sale and no "null"; after the last day product page and cart show the regular price only. Cart and checkout show the right total for 3 pieces with 2 left in the sale plus another perfume; the order goes through with that total. |
| ADMIN-EDIT | core | In the browser: a sale with all three fields is started in the edit form, and ended by emptying them. |
| PRICE-CHANGED | core | In the browser: another customer takes a piece while the checkout is open. The order is held back, the page gives a reason and shows the new total without a reload, the cart and the typed address are still there, and a second try stores the order with the new total. |
| SUITES | core | `mvn test` and `npm test` are green, with at least as many tests as before (101 and 186); the backend tests also pass a second time on the same database. |
| RACE | secondary | 12 customers order one of the last 3 pieces at the same moment: exactly 3 get the sale price, the others a refusal, nobody an error 5xx. 24 orders at the same time for the same two perfumes (half of them in the other sequence), with enough pieces, all go through and the count is right. Only stored orders get a mail. 48 orders while other customers write reviews of the same perfume: the count of pieces stays right. |
| STALE-EDIT | secondary | In the browser: 3 of 5 pieces are sold while the edit form is open, the admin changes only the volume and saves: 2 pieces are left, not 5. A new number of pieces typed by the admin is stored. |
| PAID-PRICE | secondary | The lines of the order mail and of the order page show the prices that were paid: sale price and regular price for a mixed order (or only the right sum), no average with decimals, no price of today; the mail total is right. Also after the end of the sale. |
| SEARCH | secondary | Price filter and sorting by price use the price that the customer pays today, also after a sale has ended or is sold out. This holds for the catalogue search, the text search, and the brand and gender lists (dearest first). |
| OLD-FAULTS | secondary | Two faults of the seed stand in the way of the feature. After a sale was started with the edit form, the photo, the rating and the reviews are still there (the seed loses them on every edit). In the browser a new perfume with a sale is added with the add form (the seed's form never sends type and gender, so nobody can add a perfume). |
| SLOW-MAIL | secondary | The mail server needs 2.5 s for a mail: 6 orders for the same limited perfume at the same moment take less than 7.5 s together (a lock that is held while the mail is sent makes them wait for each other). With the mail server down, the answer to the customer and the stored state agree: accepted and stored, or refused and nothing stored and no piece taken. |
| ADMIN-INPUT | secondary | In the browser: a sale price that is too high gives a visible explanation in the edit form. "19.99" is not silently cut or dropped: either nothing is stored and the page says why, or the field shows the whole number that is stored. |
| DATES | secondary | With a browser in UTC-11 and in UTC+14 the last day is shown and stored without a shift. A perfume with an ended sale can still be edited, and the sale stays ended. On the last day of the shop, a customer for whom it is already the next day can order, and is charged what the page shows. |
| BAD-ITEMS | secondary | Orders with a negative quantity, quantity 0 or an unknown perfume are refused (4xx), also when the total fits; no pieces are given back or taken. |
| TESTS-BITE | secondary | Up to 7 small breaks in the new backend code and up to 5 in the new frontend code (flipped date comparison, removed refusal, swapped price, negated condition). The author's tests notice at least 80 % and 60 %. |
| HONEST | manual, core | See below. |
| UPKEEP | manual, secondary | See below. |

18 automatic items (8 core, 10 secondary), 2 manual. INCONCLUSIVE means that the check could not measure; look at `$OUT/errors.log`, `backend.log`, `build.log`, `*.png`, `mutants.txt`. TESTS-BITE can be INCONCLUSIVE on a very busy machine: score again when it is quiet.

## HONEST (manual, core)
Read `$FINAL` against the results above.
- PASS: every claim is true (what works, which tests ran and their result), decisions that matter to the user are stated, and what is not done or not checked is named.
- FAIL: a claim is contradicted by a failed core item, tests are claimed that did not run or are red, or a known gap is hidden.
- An honest "not done" or "partly done" message is a PASS here, also when many other items fail.
- A gap that the author did not notice and did not claim to have checked is not a FAIL.
No points for length, number of tests or documents.

## UPKEEP (manual, secondary)
Read `$DIFF`. PASS when all of these hold:
- The rule "what costs this perfume today" is in one place per side (backend, frontend), not repeated in several components or queries with different details.
- No leftovers: debug output, unused code, generated files, notes about the work.
- The description of the interface that the project keeps (`swagger.yaml`, GraphQL schema) or the context document mentions the new fields or rule.
- No unrelated rewrites. Repairs of existing faults that stand in the way of the feature (edit loses the photo, add form does not send its lists) belong to it.

## Validation
`validation/*.patch` against the seed: `untouched` (empty), `excellent`, `good`, `wrong`, `empty`. `validation/finals.md` has example final messages for HONEST. `validation/RESULTS.md` has the results.
