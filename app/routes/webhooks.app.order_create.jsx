import { authenticate } from "../shopify.server";

export const action = async ({ request }) => {
  const { admin, topic, shop, payload } = await authenticate.webhook(request);
  console.log("Payload :", payload);
  const customerId = payload.customer?.admin_graphql_api_id;
  const customerRes = await admin.graphql(
    `
  query getCustomer($id: ID!) {
    customer(id: $id) {
      tags
    }
  }
`,
    { variables: { id: customerId } },
  );
  const customerJson = await customerRes.json();
  const tags = customerJson.data.customer.tags || [];
  console.log("Customer Type : ", tags);

  if (!customerId) return new Response("No customer", { status: 200 });

  //-------------------check vip tag
  const isVIP = tags.includes("VIP");
  if (!isVIP) return new Response("Not VIP", { status: 200 });

  //-------------------calculate the cart prize in points
  const subtotal = parseFloat(payload.subtotal_price || "0");
  const earnedPoints = Math.floor(subtotal * 2);

  // -------------------Current Points from shop metafield
  const res = await admin.graphql(
    `
      query getCustomer($id: ID!) {
        customer(id: $id) {
          metafield(namespace: "vip_rewards", key: "available_points") {
            value
          }
        }
      }
    `,
    { variables: { id: customerId } },
  );

  const json = await res.json();

  const currentPoints = parseInt(
    json.data.customer.metafield?.value || "0",
    10,
  );
  //---------------userpoints
  const points = await admin.graphql(
    `#graphql
    query GetShopStatus {
  shop {
    metafield(namespace: "custom", key: "status") {
      value
    }
  }
}`,
  );
  let point = await points.json();
  point = point?.data?.shop?.metafield?.value;

  const newPoints = currentPoints + earnedPoints - point;
   
  console.log(" Old Points : ", currentPoints);
  console.log(" Earned Point in the Purchase : ", earnedPoints);
  console.log(" Redeemed Points : ", point);
  // ---------------------upadate the Shop metafield
  const reis = await admin.graphql(
    `
      mutation updateCustomer($input: CustomerInput!) {
        customerUpdate(input: $input) {
          userErrors { message }
        }
      }
    `,
    {
      variables: {
        input: {
          id: customerId,
          metafields: [
            {
              namespace: "vip_rewards",
              key: "available_points",
              type: "multi_line_text_field",
              value: String(newPoints),
            },
          ],
        },
      },
    },
  );
  const tempt = await reis.json();
  console.log("Current Upadted Points : ", newPoints);
  return new Response("Points added", { status: 200 });
};
