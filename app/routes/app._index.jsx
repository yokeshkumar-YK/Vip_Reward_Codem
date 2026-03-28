import { useState, useEffect } from "react";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";

//-----------------------Loader Function------------------------------------
export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);

  /* 🔹 GET PRODUCTS (your existing code) */
  const productRes = await admin.graphql(`
    {
      products(first: 100) {
        edges {
          node {
            id
            title
            images(first:1){
              edges{ node{ url } }
            }
            variants(first:1){
            edges{ node{ price } }
          }
          }
        }
      }
    }
  `);

  const productJson = await productRes.json();

  const products = productJson.data.products.edges.map((p) => ({
    id: p.node.id,
    title: p.node.title,
    image: p.node.images.edges?.[0]?.node?.url || "",
    price: p.node.variants.edges[0]?.node.price,
  }));

  /* 🔹 GET SHOP METAFIELD */
  const shopRes = await admin.graphql(`
    {
      shop {
        id
        metafield(namespace: "vip_rewards", key: "excluded_products") {
          value
        }
      }
    }
  `);

  const shopJson = await shopRes.json();

  const metafieldValue =
    shopJson.data.shop.metafield?.value || '{"productIds": []}';

  const parsed = JSON.parse(metafieldValue);

  return {
    products,
    saved: {
      excludedProducts: parsed.productIds || [],
    },
  };
};

//--------------------------------Action Function--------------------------------------------

export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);

  const form = await request.formData();
  const payload = JSON.parse(form.get("payload"));

  const excludedProducts = payload.excludedProducts;

  /* 🔹 GET SHOP ID */
  const shopRes = await admin.graphql(`
    {
      shop { id }
    }
  `);

  const shopJson = await shopRes.json();
  const shopId = shopJson.data.shop.id;

  /* 🔹 CREATE / UPDATE METAFIELD */
  const res = await admin.graphql(
    `
    mutation setMetafield($metafields: [MetafieldsSetInput!]!) {
      metafieldsSet(metafields: $metafields) {
        metafields {
          id
          key
        }
        userErrors {
          field
          message
        }
      }
    }
  `,
    {
      variables: {
        metafields: [
          {
            ownerId: shopId,
            namespace: "vip_rewards",
            key: "excluded_products",
            type: "json", // ✅ keep this
            value: JSON.stringify({
              productIds: excludedProducts,
            }),
          },
        ],
      },
    },
  );

  const json = await res.json();

  /* 🔥 VERY IMPORTANT DEBUG */
  console.log("Metafield response 👉", JSON.stringify(json, null, 2));
  console.log("exclueded Products", JSON.stringify(excludedProducts, null, 2));

  if (json.data.metafieldsSet.userErrors.length > 0) {
    throw new Error(
      json.data.metafieldsSet.userErrors.map((e) => e.message).join(", "),
    );
  }

  return { success: true };
};

export default function Index() {
  const fetcher = useFetcher();
  const shopify = useAppBridge();
  const { products, shopId, saved } = useLoaderData(); //datas have to retain in the ui page
  //-----------------------------------states for store the data

  const [added, setAdded] = useState(saved?.excludedProducts || []);
  const [activeTab, setActiveTab] = useState("add");
  const [checked, setChecked] = useState([]);
  const [search, setSearch] = useState("");

  // ------------------------------funtions------------------

  // ----------------function to mark the product
  const toggleCheck = (id) => {
    setChecked((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id],
    );
    shopify.toast.show("Product Selected");
  };
  //----------------function to add the product

  const handleAdd = () => {
    setAdded((prev) => [...new Set([...prev, ...checked])]);
    setChecked([]);
    setActiveTab("added");
    shopify.toast.show("Products Added");
  };
  //-----------------function to remove the product
  const removeProduct = (id) => {
    setAdded((prev) => prev.filter((p) => p !== id));
    shopify.toast.show("Product Removed");
  };
  //----------------------
  const filteredProducts = products.filter((p) =>
    p.title.toLowerCase().includes(search.toLowerCase()),
  );

  //-----------submit function
  const handleSubmit = () => {
    fetcher.submit(
      {
        shopId,
        payload: JSON.stringify({
          excludedProducts: added,
        }),
      },
      { method: "post" },
    );
    shopify.toast.show("Submitted");
  };

  useEffect(() => {
    if (!saved) return;

    setAdded(saved.excludedProducts || []);
  }, [saved]);

  //-----------------------------------UI Section----------------------------------------------------
  return (
    <s-page heading="VIP Rewards And Perk System">
      <s-section padding="base">
        <h1> VIP Rewards and Perk System</h1>
        <s-paragraph>
          This is a Set up panel and excluded Product Area{" "}
        </s-paragraph>
        <s-divider></s-divider>
        <s-stack
          direction="inline"
          justifyContent="left"
          padding="small-100"
          alignItems="center"
        ></s-stack>

        {/*------------------exclude Product area ------------------------------ */}
        <s-stack direction="block">
          <s-box padding="base">
            <s-button commandFor="modal" variant="primary">
              Excluded product
            </s-button>
          </s-box>
          <s-modal id="modal" heading="Select Product">
            <s-paragraph>
              Select the Product which not undergo discount apply
            </s-paragraph>

            {/* ------------------TAB BUTTONS----------------------------------- */}
            <s-stack
              direction="inline"
              padding="base"
              justifyContent="space-evenly"
            >
              <s-button
                variant={activeTab === "add" ? "primary" : "secondary"}
                onClick={() => setActiveTab("add")}
              >
                Add Products
              </s-button>

              <s-button
                variant={activeTab === "added" ? "primary" : "secondary"}
                onClick={() => setActiveTab("added")}
              >
                Added Products
              </s-button>
            </s-stack>
            {/* ------------------Add Product Tab ----------------------------------- */}
            {activeTab === "add" && (
              <s-stack padding="base" gap="base">
                <s-search-field
                  placeholder="Search items"
                  value={search}
                  onInput={(e) => setSearch(e.target.value)}
                ></s-search-field>
                {filteredProducts
                  .filter((p) => !added.includes(p.id)) // hide added items
                  .map((p) => (
                    <s-box
                      key={p.id}
                      padding="base"
                      border="base"
                      borderRadius="base"
                    >
                      <s-stack
                        direction="inline"
                        alignment="center"
                        justifyContent="space-between"
                        gap="base"
                      >
                        <s-stack
                          direction="inline"
                          alignment="center"
                          gap="base"
                        >
                          <s-checkbox
                            checked={checked.includes(p.id)}
                            onChange={() => toggleCheck(p.id)}
                          />

                          <img src={p.image} width="40" height="40" />

                          <s-stack direction="block" gap="none">
                            <s-text>{p.title}</s-text>
                            <s-text tone="subdued">{p.stock} available</s-text>
                          </s-stack>
                        </s-stack>

                        <s-text>${p.price}</s-text>
                      </s-stack>
                    </s-box>
                  ))}
              </s-stack>
            )}
            {/* ------------------Added Products Tab ----------------------------------- */}

            {activeTab === "added" && (
              <s-stack padding="base" gap="base">
                {products
                  .filter((p) => added.includes(p.id))
                  .map((p) => (
                    <s-box
                      key={p.id}
                      padding="base"
                      border="base"
                      borderRadius="base"
                    >
                      <s-stack
                        direction="inline"
                        alignment="center"
                        justifyContent="space-between"
                        gap="base"
                      >
                        <s-stack
                          direction="inline"
                          alignment="center"
                          gap="base"
                        >
                          <img src={p.image} width="40" height="40" />
                          <s-text>{p.title}</s-text>
                        </s-stack>

                        <s-button
                          variant="primary"
                          tone="critical"
                          onClick={() => removeProduct(p.id)}
                        >
                          Remove
                        </s-button>
                      </s-stack>
                    </s-box>
                  ))}
              </s-stack>
            )}
            <s-button
              slot="secondary-actions"
              commandFor="modal"
              command="--hide"
            >
              Close
            </s-button>
            <s-button
              slot="primary-action"
              variant="primary"
              onClick={handleAdd}
              disabled={checked.length === 0}
            >
              Add
            </s-button>
          </s-modal>

          {/* -----------------submit area------------------------ */}

          <p>Selected Product Will be Excluded From Discount</p>

          <s-stack padding="small-200" alignItems="center">
            <s-button type="submit" tone="success" onClick={handleSubmit}>
              Submit
            </s-button>
          </s-stack>
        </s-stack>
      </s-section>
    </s-page>
  );
}
