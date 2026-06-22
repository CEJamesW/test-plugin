import test from "node:test";
import assert from "node:assert/strict";

import {
  createDomSourceExtractor,
  createPageContextExtractor,
  trimPageContext
} from "../src/content/dom-source.js";

test("extractPageContext removes extension chrome and keeps visible question context", () => {
  const hostId = "test-plugin-root";
  const documentLike = createDocumentLike(
    element("body", {}, [
      element("main", {}, [
        element("h1", {}, [text("阅读材料，完成题目")]),
        element("p", {}, [text("材料一：甲、乙两地的温度数据如下。")]),
        element("table", {}, [
          element("tr", {}, [element("td", {}, [text("甲地")]), element("td", {}, [text("18℃")])]),
          element("tr", {}, [element("td", {}, [text("乙地")]), element("td", {}, [text("22℃")])])
        ]),
        element("p", {}, [text("问题：哪一地温度更高？")]),
        element("label", {}, [text("A. 甲地")]),
        element("label", {}, [text("B. 乙地")])
      ]),
      element("script", {}, [text("console.log('noise')")]),
      element("div", { hidden: true }, [text("隐藏答案")]),
      element("div", { id: hostId }, [text("开整 panel")])
    ])
  );

  const extractPageContext = createPageContextExtractor(documentLike, hostId, {
    getComputedStyle: visibleStyle,
    maxChars: 2000
  });

  const pageContext = extractPageContext();

  assert.match(pageContext, /阅读材料，完成题目/);
  assert.match(pageContext, /材料一：甲、乙两地的温度数据如下。/);
  assert.match(pageContext, /甲地/);
  assert.match(pageContext, /乙地/);
  assert.match(pageContext, /A\. 甲地/);
  assert.match(pageContext, /B\. 乙地/);
  assert.doesNotMatch(pageContext, /console/);
  assert.doesNotMatch(pageContext, /隐藏答案/);
  assert.doesNotMatch(pageContext, /panel/);
});

test("legacy createDomSourceExtractor now returns compact visible page context", () => {
  const documentLike = createDocumentLike(
    element("body", {}, [
      element("p", {}, [text("题目正文")]),
      element("style", {}, [text(".hidden { display: none; }")])
    ])
  );

  const extractDomHtml = createDomSourceExtractor(documentLike, "missing-host", {
    getComputedStyle: visibleStyle
  });

  assert.equal(extractDomHtml(), "题目正文");
});

test("trimPageContext uses a deterministic hard cap instead of arbitrary deletion", () => {
  const context = trimPageContext("一".repeat(20), 8);

  assert.match(context, /^一{8}/);
  assert.match(context, /已在 8 字符处截断/);
});

function createDocumentLike(body) {
  return {
    body,
    documentElement: body
  };
}

function element(tagName, attrs = {}, childNodes = []) {
  return {
    nodeType: 1,
    tagName: tagName.toUpperCase(),
    id: attrs.id || "",
    hidden: Boolean(attrs.hidden),
    childNodes,
    value: attrs.value || "",
    placeholder: attrs.placeholder || "",
    type: attrs.type || "",
    checked: Boolean(attrs.checked),
    options: attrs.options || [],
    getAttribute(name) {
      return attrs[name] ?? null;
    }
  };
}

function text(nodeValue) {
  return {
    nodeType: 3,
    nodeValue
  };
}

function visibleStyle() {
  return {
    display: "block",
    visibility: "visible",
    opacity: "1"
  };
}
