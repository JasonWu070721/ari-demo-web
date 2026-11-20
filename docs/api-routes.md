# MSW API 路由目錄

[返回文件索引](README.md) · [API 合約](api.md)

本目錄列出目前註冊的 HTTP handler。所有路徑均加上 `/api/v1`。冒號參數為動態值，大小寫依原始路由，例如 `/editor/workOrders`。共 164 個 HTTP handler 宣告，展開為 170 筆路由條目，涵蓋 32 個 handler 檔案，通用路由的 resource 再由領域定義驗證。

目錄按來源檔案排序，實際匹配順序由 [handlers.ts](../mocks/handlers.ts) 的註冊順序決定。權限、payload、版本與重試規則見 API 合約及對應功能文件。

`tests/docs.test.mjs` 會從 TypeScript AST 重新列舉路由，檢查本目錄是否涵蓋目前的 method、path 及來源檔案。新增或變更 handler 時同步更新此目錄。

## accounting-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| POST | `/accounting/documents` | [accounting-handlers.ts L24](../mocks/accounting-handlers.ts) |
| PATCH | `/accounting/documents/:id` | [accounting-handlers.ts L69](../mocks/accounting-handlers.ts) |
| POST | `/accounting/:id/actions` | [accounting-handlers.ts L134](../mocks/accounting-handlers.ts) |
| POST | `/accounting/:id/finalize` | [accounting-handlers.ts L188](../mocks/accounting-handlers.ts) |
| POST | `/accounting/extract` | [accounting-handlers.ts L285](../mocks/accounting-handlers.ts) |
| GET | `/accounting/:id/preview` | [accounting-handlers.ts L316](../mocks/accounting-handlers.ts) |

## appointment-document-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| POST | `/appointments/:id/work-order` | [appointment-document-handlers.ts L72](../mocks/appointment-document-handlers.ts) |
| POST | `/appointments/:id/document` | [appointment-document-handlers.ts L128](../mocks/appointment-document-handlers.ts) |

## booking-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| GET | `/booking/settings` | [booking-handlers.ts L31](../mocks/booking-handlers.ts) |
| PATCH | `/booking/settings` | [booking-handlers.ts L34](../mocks/booking-handlers.ts) |
| GET | `/booking/availability` | [booking-handlers.ts L133](../mocks/booking-handlers.ts) |
| POST | `/booking` | [booking-handlers.ts L155](../mocks/booking-handlers.ts) |

## campaign-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| POST | `/campaigns` | [campaign-handlers.ts L158](../mocks/campaign-handlers.ts) |
| PATCH | `/campaigns/:id` | [campaign-handlers.ts L168](../mocks/campaign-handlers.ts) |
| POST | `/campaigns/contacts` | [campaign-handlers.ts L184](../mocks/campaign-handlers.ts) |
| POST | `/campaigns/:id/validate` | [campaign-handlers.ts L203](../mocks/campaign-handlers.ts) |
| POST | `/campaigns/:id/send` | [campaign-handlers.ts L221](../mocks/campaign-handlers.ts) |
| POST | `/campaigns/:id/duplicate` | [campaign-handlers.ts L241](../mocks/campaign-handlers.ts) |

## crm-assist-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| GET | `/crm-assists/:resource/samples` | [crm-assist-handlers.ts L139](../mocks/crm-assist-handlers.ts) |
| POST | `/crm-assists/:resource/lookup` | [crm-assist-handlers.ts L146](../mocks/crm-assist-handlers.ts) |

## detail-hub-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| GET | `/customers/:id/credit` | [detail-hub-handlers.ts L16](../mocks/detail-hub-handlers.ts) |
| POST | `/customers/:id/credit` | [detail-hub-handlers.ts L26](../mocks/detail-hub-handlers.ts) |
| GET | `/vehicles/:id/nhtsa` | [detail-hub-handlers.ts L63](../mocks/detail-hub-handlers.ts) |
| GET | `/vehicles/:id/history` | [detail-hub-handlers.ts L82](../mocks/detail-hub-handlers.ts) |

## diagnostic-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| POST | `/carmd/report` | [diagnostic-handlers.ts L91](../mocks/diagnostic-handlers.ts) |
| GET | `/obd/configuration` | [diagnostic-handlers.ts L146](../mocks/diagnostic-handlers.ts) |
| POST | `/obd/session` | [diagnostic-handlers.ts L153](../mocks/diagnostic-handlers.ts) |
| GET | `/obd/live` | [diagnostic-handlers.ts L174](../mocks/diagnostic-handlers.ts) |
| POST | `/obd/clear` | [diagnostic-handlers.ts L198](../mocks/diagnostic-handlers.ts) |
| GET | `/labor-guides/catalog` | [diagnostic-handlers.ts L207](../mocks/diagnostic-handlers.ts) |
| POST | `/labor-guides/transfer` | [diagnostic-handlers.ts L219](../mocks/diagnostic-handlers.ts) |

## document-catalog-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| POST | `/document-catalog/:resource` | [document-catalog-handlers.ts L13](../mocks/document-catalog-handlers.ts) |

## document-draft-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| POST | `/document-drafts` | [document-draft-handlers.ts L46](../mocks/document-draft-handlers.ts) |
| GET | `/document-drafts/:id/recovery` | [document-draft-handlers.ts L146](../mocks/document-draft-handlers.ts) |
| POST | `/document-drafts/:id/recover` | [document-draft-handlers.ts L169](../mocks/document-draft-handlers.ts) |
| GET | `/document-drafts/:id` | [document-draft-handlers.ts L278](../mocks/document-draft-handlers.ts) |
| DELETE | `/document-drafts/:id` | [document-draft-handlers.ts L285](../mocks/document-draft-handlers.ts) |
| POST | `/document-drafts/:id/append` | [document-draft-handlers.ts L297](../mocks/document-draft-handlers.ts) |

## engagement-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| POST | `/activity/comments` | [engagement-handlers.ts L13](../mocks/engagement-handlers.ts) |
| POST | `/leads/events` | [engagement-handlers.ts L54](../mocks/engagement-handlers.ts) |
| GET | `/leads/metrics` | [engagement-handlers.ts L78](../mocks/engagement-handlers.ts) |
| POST | `/reviews/request` | [engagement-handlers.ts L117](../mocks/engagement-handlers.ts) |
| GET | `/activity/sessions` | [engagement-handlers.ts L158](../mocks/engagement-handlers.ts) |
| POST | `/activity/sessions/:id/logout` | [engagement-handlers.ts L186](../mocks/engagement-handlers.ts) |

## financing-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| POST | `/financing/merchant/:action` | [financing-handlers.ts L158](../mocks/financing-handlers.ts) |
| POST | `/financing/applications` | [financing-handlers.ts L194](../mocks/financing-handlers.ts) |
| PATCH | `/financing/applications/:id` | [financing-handlers.ts L257](../mocks/financing-handlers.ts) |
| POST | `/financing/applications/:id/actions` | [financing-handlers.ts L312](../mocks/financing-handlers.ts) |

## handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| GET | `/workspace` | [handlers.ts L157](../mocks/handlers.ts) |
| GET | `/customers` | [handlers.ts L175](../mocks/handlers.ts) |
| GET | `/vehicles` | [handlers.ts L175](../mocks/handlers.ts) |
| GET | `/work-orders` | [handlers.ts L175](../mocks/handlers.ts) |
| GET | `/invoices` | [handlers.ts L175](../mocks/handlers.ts) |
| GET | `/appointments` | [handlers.ts L175](../mocks/handlers.ts) |
| GET | `/parts` | [handlers.ts L175](../mocks/handlers.ts) |
| GET | `/payments` | [handlers.ts L175](../mocks/handlers.ts) |
| POST | `/customers` | [handlers.ts L183](../mocks/handlers.ts) |
| POST | `/vehicles` | [handlers.ts L203](../mocks/handlers.ts) |
| POST | `/work-orders` | [handlers.ts L244](../mocks/handlers.ts) |
| PATCH | `/work-orders/:id` | [handlers.ts L278](../mocks/handlers.ts) |
| POST | `/work-orders/:id/invoice` | [handlers.ts L306](../mocks/handlers.ts) |
| POST | `/estimates` | [handlers.ts L321](../mocks/handlers.ts) |
| POST | `/invoices/:id/convert` | [handlers.ts L356](../mocks/handlers.ts) |
| POST | `/invoices/:id/payments` | [handlers.ts L395](../mocks/handlers.ts) |
| POST | `/appointments` | [handlers.ts L552](../mocks/handlers.ts) |
| PATCH | `/appointments/:id` | [handlers.ts L593](../mocks/handlers.ts) |
| POST | `/parts` | [handlers.ts L613](../mocks/handlers.ts) |
| PATCH | `/parts/:id` | [handlers.ts L646](../mocks/handlers.ts) |
| PATCH | `/settings` | [handlers.ts L658](../mocks/handlers.ts) |
| POST | `/reset` | [handlers.ts L697](../mocks/handlers.ts) |

## inspection-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| POST | `/inspection-templates` | [inspection-handlers.ts L184](../mocks/inspection-handlers.ts) |
| PATCH | `/inspection-templates/:id` | [inspection-handlers.ts L197](../mocks/inspection-handlers.ts) |
| POST | `/inspection-workspace` | [inspection-handlers.ts L229](../mocks/inspection-handlers.ts) |
| PATCH | `/inspection-workspace/:id` | [inspection-handlers.ts L244](../mocks/inspection-handlers.ts) |

## integration-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| POST | `/tax-setup` | [integration-handlers.ts L20](../mocks/integration-handlers.ts) |
| POST | `/integration-setup/:provider` | [integration-handlers.ts L62](../mocks/integration-handlers.ts) |

## inventory-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| POST | `/inventory/services` | [inventory-handlers.ts L17](../mocks/inventory-handlers.ts) |
| PATCH | `/inventory/services/:id` | [inventory-handlers.ts L51](../mocks/inventory-handlers.ts) |
| GET | `/inventory/services/catalog` | [inventory-handlers.ts L85](../mocks/inventory-handlers.ts) |
| POST | `/inventory/services/import` | [inventory-handlers.ts L100](../mocks/inventory-handlers.ts) |
| POST | `/inventory/packages` | [inventory-handlers.ts L134](../mocks/inventory-handlers.ts) |
| PATCH | `/inventory/packages/:id` | [inventory-handlers.ts L152](../mocks/inventory-handlers.ts) |
| GET | `/inventory` | [inventory-handlers.ts L171](../mocks/inventory-handlers.ts) |
| PATCH | `/inventory/batch` | [inventory-handlers.ts L172](../mocks/inventory-handlers.ts) |
| GET | `/inventory/barcode` | [inventory-handlers.ts L226](../mocks/inventory-handlers.ts) |
| GET | `/inventory/supplier-search` | [inventory-handlers.ts L238](../mocks/inventory-handlers.ts) |
| POST | `/inventory/stage` | [inventory-handlers.ts L270](../mocks/inventory-handlers.ts) |
| POST | `/inventory/add` | [inventory-handlers.ts L306](../mocks/inventory-handlers.ts) |

## invoice-status-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| POST | `/invoices/:id/status` | [invoice-status-handlers.ts L9](../mocks/invoice-status-handlers.ts) |

## job-card-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| PATCH | `/work-orders/:id/details` | [job-card-handlers.ts L55](../mocks/job-card-handlers.ts) |
| POST | `/work-orders/:id/attachments` | [job-card-handlers.ts L83](../mocks/job-card-handlers.ts) |
| DELETE | `/work-orders/:id/attachments/:attachmentId` | [job-card-handlers.ts L133](../mocks/job-card-handlers.ts) |
| POST | `/work-orders/:id/actions` | [job-card-handlers.ts L164](../mocks/job-card-handlers.ts) |

## notification-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| POST | `/notifications/process` | [notification-handlers.ts L14](../mocks/notification-handlers.ts) |
| POST | `/notifications/:id/preview` | [notification-handlers.ts L27](../mocks/notification-handlers.ts) |
| POST | `/notifications/:id/deliver` | [notification-handlers.ts L60](../mocks/notification-handlers.ts) |

## payment-edit-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| PATCH | `/payments/:id` | [payment-edit-handlers.ts L43](../mocks/payment-edit-handlers.ts) |
| POST | `/payments/:id/actions` | [payment-edit-handlers.ts L218](../mocks/payment-edit-handlers.ts) |

## payment-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| POST | `/pos/pair` | [payment-handlers.ts L38](../mocks/payment-handlers.ts) |
| POST | `/pos/:id/disconnect` | [payment-handlers.ts L81](../mocks/payment-handlers.ts) |
| POST | `/payments/batch` | [payment-handlers.ts L92](../mocks/payment-handlers.ts) |
| POST | `/payments/:id/transaction` | [payment-handlers.ts L260](../mocks/payment-handlers.ts) |

## portal-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| POST | `/client-portal/:id/pay-deposit` | [portal-handlers.ts](../mocks/portal-handlers.ts) |
| POST | `/client-portal/:id/review` | [portal-handlers.ts](../mocks/portal-handlers.ts) |
| POST | `/client-portal/:id/approve` | [portal-handlers.ts](../mocks/portal-handlers.ts) |
| POST | `/client-portal/messages` | [portal-handlers.ts](../mocks/portal-handlers.ts) |

## procurement-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| GET | `/procurement/search` | [procurement-handlers.ts L17](../mocks/procurement-handlers.ts) |
| POST | `/procurement/prepare-items` | [procurement-handlers.ts L38](../mocks/procurement-handlers.ts) |
| POST | `/procurement/orders` | [procurement-handlers.ts L115](../mocks/procurement-handlers.ts) |

## receipt-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| GET | `/payment-receipts/:id` | [receipt-handlers.ts L6](../mocks/receipt-handlers.ts) |

## reminder-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| POST | `/reminders` | [reminder-handlers.ts L22](../mocks/reminder-handlers.ts) |
| PATCH | `/reminders/:id` | [reminder-handlers.ts L62](../mocks/reminder-handlers.ts) |
| POST | `/reminders/:id/actions` | [reminder-handlers.ts L89](../mocks/reminder-handlers.ts) |

## replica-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| POST | `/payments/:id/receive` | [replica-handlers.ts L569](../mocks/replica-handlers.ts) |
| POST | `/invoices/:id/deposit-request` | [replica-handlers.ts L583](../mocks/replica-handlers.ts) |
| POST | `/invoices/:id/send` | [replica-handlers.ts L660](../mocks/replica-handlers.ts) |
| GET | `/records/:resource` | [replica-handlers.ts L692](../mocks/replica-handlers.ts) |
| POST | `/records/:resource` | [replica-handlers.ts L702](../mocks/replica-handlers.ts) |
| PATCH | `/records/:resource/:id` | [replica-handlers.ts L849](../mocks/replica-handlers.ts) |
| POST | `/records/:resource/:id/actions` | [replica-handlers.ts L1016](../mocks/replica-handlers.ts) |
| POST | `/editor/:resource` | [replica-handlers.ts L1232](../mocks/replica-handlers.ts) |
| PATCH | `/editor/:resource/:id` | [replica-handlers.ts L1404](../mocks/replica-handlers.ts) |
| POST | `/delete-records` | [replica-handlers.ts L1621](../mocks/replica-handlers.ts) |
| PATCH | `/preferences` | [replica-handlers.ts L1738](../mocks/replica-handlers.ts) |
| POST | `/email/test` | [replica-handlers.ts L1839](../mocks/replica-handlers.ts) |
| POST | `/integrations/:provider/sync` | [replica-handlers.ts L1857](../mocks/replica-handlers.ts) |
| POST | `/import` | [replica-handlers.ts L1907](../mocks/replica-handlers.ts) |
| POST | `/trash/:id/restore` | [replica-handlers.ts L1976](../mocks/replica-handlers.ts) |
| DELETE | `/trash` | [replica-handlers.ts L2053](../mocks/replica-handlers.ts) |
| DELETE | `/trash/:id` | [replica-handlers.ts L2061](../mocks/replica-handlers.ts) |
| POST | `/diagnostics/lookup` | [replica-handlers.ts L2067](../mocks/replica-handlers.ts) |
| GET | `/obd/live` | [replica-handlers.ts L2116](../mocks/replica-handlers.ts) |
| POST | `/obd/clear` | [replica-handlers.ts L2133](../mocks/replica-handlers.ts) |
| GET | `/vehicle-info/:id` | [replica-handlers.ts L2140](../mocks/replica-handlers.ts) |
| POST | `/labor-guides/assist` | [replica-handlers.ts L2159](../mocks/replica-handlers.ts) |
| POST | `/labor-guides/work-order` | [replica-handlers.ts L2175](../mocks/replica-handlers.ts) |
| POST | `/booking` | [replica-handlers.ts L2213](../mocks/replica-handlers.ts) |

## report-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| GET | `/reports` | [report-handlers.ts L28](../mocks/report-handlers.ts) |
| GET | `/dashboard` | [report-handlers.ts L71](../mocks/report-handlers.ts) |

## session-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| GET | `/session` | [session-handlers.ts L8](../mocks/session-handlers.ts) |
| GET | `/session/users` | [session-handlers.ts L13](../mocks/session-handlers.ts) |
| POST | `/session/login` | [session-handlers.ts L35](../mocks/session-handlers.ts) |
| POST | `/session/logout` | [session-handlers.ts L73](../mocks/session-handlers.ts) |

## settings-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| POST | `/email/setup` | [settings-handlers.ts L9](../mocks/settings-handlers.ts) |
| POST | `/email/disconnect` | [settings-handlers.ts L41](../mocks/settings-handlers.ts) |
| POST | `/account/subscription` | [settings-handlers.ts L51](../mocks/settings-handlers.ts) |
| POST | `/account/credits` | [settings-handlers.ts L69](../mocks/settings-handlers.ts) |

## template-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| PATCH | `/templates/assignment/:kind/:id` | [template-handlers.ts L92](../mocks/template-handlers.ts) |
| GET | `/templates` | [template-handlers.ts L168](../mocks/template-handlers.ts) |
| POST | `/templates/render` | [template-handlers.ts L171](../mocks/template-handlers.ts) |
| POST | `/templates` | [template-handlers.ts L204](../mocks/template-handlers.ts) |
| GET | `/templates/:id/backup` | [template-handlers.ts L220](../mocks/template-handlers.ts) |
| POST | `/templates/:id/backup` | [template-handlers.ts L226](../mocks/template-handlers.ts) |
| GET | `/templates/:id/history` | [template-handlers.ts L253](../mocks/template-handlers.ts) |
| PATCH | `/templates/:id` | [template-handlers.ts L260](../mocks/template-handlers.ts) |
| POST | `/templates/:id/jobs` | [template-handlers.ts L293](../mocks/template-handlers.ts) |
| GET | `/templates/:id/jobs/:jobId` | [template-handlers.ts L323](../mocks/template-handlers.ts) |
| DELETE | `/templates/:id/jobs/:jobId` | [template-handlers.ts L347](../mocks/template-handlers.ts) |

## time-tracking-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| GET | `/time-tracking/overview` | [time-tracking-handlers.ts L22](../mocks/time-tracking-handlers.ts) |
| POST | `/time-tracking/activities` | [time-tracking-handlers.ts L36](../mocks/time-tracking-handlers.ts) |
| PATCH | `/time-tracking/activities/:id` | [time-tracking-handlers.ts L69](../mocks/time-tracking-handlers.ts) |
| POST | `/time-tracking/clock-in` | [time-tracking-handlers.ts L168](../mocks/time-tracking-handlers.ts) |
| POST | `/time-tracking/:id/clock-out` | [time-tracking-handlers.ts L231](../mocks/time-tracking-handlers.ts) |

## workflow-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| PATCH | `/workflow/columns` | [workflow-handlers.ts L17](../mocks/workflow-handlers.ts) |
| POST | `/workflow/move` | [workflow-handlers.ts L70](../mocks/workflow-handlers.ts) |
| PATCH | `/workflow/orders/:id/tasks` | [workflow-handlers.ts L121](../mocks/workflow-handlers.ts) |

## workspace-settings-handlers.ts

| Method | Path | 實作來源 |
| --- | --- | --- |
| PATCH | `/view-preferences/:id` | [workspace-settings-handlers.ts L10](../mocks/workspace-settings-handlers.ts) |
| POST | `/account/reset-columns` | [workspace-settings-handlers.ts L31](../mocks/workspace-settings-handlers.ts) |
| POST | `/account/password-reset` | [workspace-settings-handlers.ts L39](../mocks/workspace-settings-handlers.ts) |
| POST | `/account/delete-request` | [workspace-settings-handlers.ts L48](../mocks/workspace-settings-handlers.ts) |
