import { authenticate } from "../shopify.server";
export const action = async ({ request }) => {
  console.log("App Proxy Hitted.............");
  const { admin } = await authenticate.public.appProxy(request);
  const body = await request.json();
  const userpoints = parseInt(body.points);
  console.log("userpoints : ", userpoints);
  //------------------------------Excluded Product ids
  const shopRes = await admin.graphql(`
      {
        shop {
          metafield(namespace: "vip_rewards", key: "excluded_products") {
            value
          }
        }
      }
    `);

  const shopData = await shopRes.json();

  const excludedProducts =
    JSON.parse(shopData?.data?.shop?.metafield?.value || '{"productIds":[]}')
      .productIds || [];

  console.log("Excluded Products : ", excludedProducts);

  //-----------------------Get All Products
  const response = await admin.graphql(
    `#graphql
  query GetProducts {
    products(first: 50) {
      nodes {
        id
      }
    }
  }`,
  );
  const temp = await response.json();
  const allproducts = temp?.data?.products?.nodes;
  console.log("All Products ids : ", allproducts);
  //---------------eligible products
  const allowedproducts = allproducts
    .filter((p) => !excludedProducts.includes(p.id))
    .map((p) => p.id);
  console.log("allowed product : ", allowedproducts);

  const discountCode = "VIP" + Math.floor(Math.random() * 100000);
  //-------------------Shop Id Extraction

  const shopRespo = await admin.graphql(`
    query {
      shop {
        id
      }
    }
  `);

  const shopjson = await shopRespo.json();
  const shopid = shopjson?.data?.shop?.id;
  console.log("shopid : ", shopid);

  /* 🔹 CREATE DISCOUNT */

  await admin.graphql(`
    mutation {
      discountCodeBasicCreate(
        basicCodeDiscount: {
          title: "${discountCode}",
          code: "${discountCode}",
          startsAt: "${new Date().toISOString()}",
          customerSelection: { all: true },
          customerGets: {
            value: {
              discountAmount: {
                amount: "${(userpoints / 100).toFixed(2)}",
                appliesOnEachItem: false
              }
            },
            items: {
              products: {
                productsToAdd: ${JSON.stringify(allowedproducts)}
              }
            }
          },
          appliesOncePerCustomer: true
        }
      ) {
        userErrors {
          message
        }
      }
    }
  `);

  const sec = await admin.graphql(
    `#graphql
    mutation MetafieldsSet($metafields: [MetafieldsSetInput!]!) {
      metafieldsSet(metafields: $metafields) {
        userErrors {
          message
        }
      }
    }`,
    {
      variables: {
        metafields: [
          {
            namespace: "custom",
            key: "status",
            type: "single_line_text_field",
            value: String(Math.round(userpoints)),
            ownerId: shopid,
          },
        ],
      },
    },
  );
  const some = await sec.json();
  console.log("metavalue : ", JSON.stringify(some, null, 2));

  return new Response(
    JSON.stringify({
      success: true,
      discountCode: discountCode,
    }),
    {
      headers: { "Content-Type": "application/json" },
    },
  );
};
