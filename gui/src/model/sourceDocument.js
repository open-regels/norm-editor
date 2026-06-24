import { Sentence } from './sentence.js'

export class SourceDocument {
  constructor(jsonLdObject, isUpdateOf = null) {
    this._id = jsonLdObject['@context']['@base']
    const rootElement = jsonLdObject['@graph'].find((d) => d['@type'] == 'src:Source')
    this._title = rootElement.title

    this._sentenceTree = this.parseElementTree(rootElement, 0) //root is level 0

    //all sentences are collapsed by default. expand the root to show sentences at the highest level
    this._sentenceTree.collapsed = false
    this._sentenceTree.visible = true
    this._sentenceTree.selected = true //this recursively sets all sentences to be selected

    //keep original jsonLd so it can be stored together with the interpretation
    this._jsonLd = jsonLdObject

    //the id of the older version of the document that this is based on, if any.
    this._isUpdateOf = isUpdateOf
  }

  get id() {
    return this._id
  }
  get title() {
    return this._title
  }
  set title(title) {
    this._title = title
  }
  get isUpdateOf() {
    return this._isUpdateOf
  }
  get sentenceTree() {
    return this._sentenceTree
  }

  //sentence tree as list
  get sentences() {
    return this._sentenceTree.sentenceTreeAsList
  }

  get jsonLd() {
    return this._jsonLd
  }

  getSnippetsForAnnotation(annotation) {
    //check all snippets to see if they contain given annotation
    return this.sentences
      .map((s) => s.snippets)
      .flat()
      .filter((snippet) => snippet.annotations.some((a) => a.id == annotation.id))
  }

  getAnnotationsForFrame(frame) {
    const annotations = this.sentences
      .map((s) => s.snippets.map((snippet) => snippet.annotations))
      .flat()
      .flat()
      .filter((annotation, index, array) => array.findIndex((a) => a.id == annotation.id) === index)
    return annotations.filter((a) => a.frame?.id == frame.id)
  }

  deleteAnnotationsForFrame(frame) {
    const annotations = this.getAnnotationsForFrame(frame)
    annotations.forEach((a) => this.deleteAnnotation(a))
  }

  //remove annotation from snippets
  deleteAnnotation(annotation) {
    const snippets = this.sentences.map((s) => s.snippets).flat()
    snippets.forEach((s) => s.deleteAnnotation(annotation))
  }

  //return all sentences that have snippets with annotations for frame
  getSentencesForFrame(frame) {
    return this.sentences.filter((sentence) =>
      sentence.snippets.some((snippet) =>
        snippet.annotations.some((a) => a.frame && a.frame.id == frame.id),
      ),
    )
  }

  //parse Choppr element into tree of sentences
  parseElementTree(element, level) {
    const sentence = new Sentence(element.id, element.IRI, this)
    sentence.level = level

    if (element['@type'] == 'src:Source') {
      sentence.parent = null
      element.children.forEach((childElement) => {
        const childSentence = this.parseElementTree(childElement, level + 1)
        sentence.addChild(childSentence)
        childSentence.parent = sentence
      })
    } else if (element['@type'].includes('src:NonLeafElement')) {
      let headerChildElement = null
      if ('containsAsHeader' in element) {
        //replace this element by its header element
        headerChildElement = element.children.find((child) => child.IRI == element.containsAsHeader)
        sentence.isHeader = true
      } else {
        headerChildElement = element.children[0]
        sentence.isHeader = false
      }
      sentence.content =
        'content' in headerChildElement
          ? headerChildElement.content
          : `${element.typeLabel ? element.typeLabel : ''} ${element.numbering}`
      sentence.id = headerChildElement.id
      sentence.iri = headerChildElement.IRI
      //add children, except the one that is the header child element
      element.children.forEach((childElement) => {
        if (childElement != headerChildElement) {
          const childSentence = this.parseElementTree(childElement, level + 1)
          sentence.addChild(childSentence)
          childSentence.parent = sentence
        }
      })
    } else if (element['@type'].includes('src:LeafElement')) {
      sentence.content = element.content
    }
    return sentence
  }
}
