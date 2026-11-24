#    Copyright 2023 Nederlandse Organisatie voor Toegepast Natuur-
#     wetenschappelijk Onderzoek TNO / TNO, Netherlands Organisation for
#     applied scientific research

#    Licensed under the Apache License, Version 2.0 (the "License");
#    you may not use this file except in compliance with the License.
#    You may obtain a copy of the License at

#        http://www.apache.org/licenses/LICENSE-2.0

#    Unless required by applicable law or agreed to in writing, software
#    distributed under the License is distributed on an "AS IS" BASIS,
#    WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
#    See the License for the specific language governing permissions and
#    limitations under the License.

"""Editor task JSON -> Flint RDF (the former wrap_up_api)."""

import logging
import uuid
from datetime import datetime

import pytz
from pyld import jsonld
from rdflib import OWL, PROV, RDF, RDFS, XSD, BNode, Dataset, Graph, Literal, URIRef
from rdflib.collection import Collection
from rdflib.exceptions import UniquenessError

from .vocab import (
    CALC,
    CHOPPR,
    CHOPPR_BASE,
    CO,
    EDITOR,
    FACT_SUBTYPES,
    FLINT,
    OA,
    SRC,
    id_to_iri,
)

log = logging.getLogger(__name__)

# Frame typeIds the editor can emit; anything else is treated as a plain Fact
FRAME_TYPES = {
    "act": FLINT.Act,
    "fact": FLINT.Fact,
    "other": FLINT.Fact,
    "claim_duty": FLINT.Duty,
}


def generate_unique_uri():
    """
    Generates a unique URI using the current UTC timestamp formatted without spaces, punctuation, and special characters.
    """
    unique_id = uuid.uuid4()
    timestamp = datetime.now(pytz.utc).strftime("%Y%m%d%H%M%S%f")
    return f"{unique_id}{timestamp}"


def process_comment(comment, g):
    """
    Process comment metadata.

    Previously discussed here: https://gitlab.com/normativesystems/knowledge-modeling/flint-ontology/-/issues/31#note_2124973726
    Linking the comment to a frame happens in the parent function.

        Parameters:
            comment(dict): JSON representation of the comment to be parsed
            g(rdflib.Graph()): The RDF graph to add the parse result to
        Returns:
            comment_uri(Node): The node representing the comment.
    """
    # Set up result variables
    comment_uri = BNode()
    g.add((comment_uri, RDF.type, OA.Annotation))
    g.add((comment_uri, RDF.type, PROV.Entity))
    edited_comment_uri = None  # Only instantiate for edit date
    if isinstance(comment, str):
        # Legacy form (still allowed by the schema): the comment is only its content
        comment = {"content": comment}
    # Retrieve relevant data
    content = comment.get("content")
    author = comment.get("author")
    creation_date = comment.get("createdAt")
    edit_date = comment.get("lastEditedAt")
    # NOTE We are not checking if the date strings follow any particular format here
    # Create content RDF
    if not edit_date:
        # If there is also an edited comment,
        # the content should be used for the body
        # of that edited comment instead of the original.
        if isinstance(content, str):
            g.add((comment_uri, OA.bodyValue, Literal(content)))
        else:
            log.warning("Could not parse comment body as a string: %s", content)
    # Create author RDF
    if author:
        if isinstance(author, str):
            g.add((comment_uri, PROV.wasAttributedTo, Literal(author)))
        else:
            log.warning("Could not parse author as a string: %s", author)
    # Create creation_date RDF
    if creation_date:
        if isinstance(creation_date, str):
            # Create an activity
            creation_activity_uri = BNode()
            g.add((creation_activity_uri, RDF.type, PROV.Activity))
            g.add((comment_uri, PROV.wasGeneratedBy, creation_activity_uri))
            creation_date_literal = Literal(creation_date, datatype=XSD.dateTime)
            g.add((creation_activity_uri, PROV.endedAtTime, creation_date_literal))

            # Associate the creation activity with the author
            if isinstance(author, str):
                g.add((creation_activity_uri, PROV.wasAssociatedWith, Literal(author)))
        else:
            log.warning("Could not parse creation date as a string: %s", creation_date)
    # Create edit_date RDF
    if edit_date:
        if isinstance(edit_date, str):
            edited_comment_uri = BNode()
            g.add((edited_comment_uri, RDF.type, OA.Annotation))
            g.add((edited_comment_uri, RDF.type, PROV.Entity))
            # Add the edit activity
            edit_activity_uri = BNode()
            g.add((edit_activity_uri, RDF.type, PROV.Activity))
            g.add((edited_comment_uri, PROV.wasGeneratedBy, edit_activity_uri))
            edit_date_literal = Literal(edit_date, datatype=XSD.dateTime)
            g.add((edit_activity_uri, PROV.endedAtTime, edit_date_literal))
            g.add((edit_activity_uri, PROV.used, comment_uri))
            # NOTE there is no known editor, so no one associated to this activity
            # Add the comment body
            if isinstance(content, str):
                g.add((edited_comment_uri, OA.bodyValue, Literal(content)))
            else:
                log.warning("Could not parse comment body as a string: %s", content)
            # Add comment attribution (to the original author)
            if isinstance(author, str):
                g.add((edited_comment_uri, PROV.wasAttributedTo, Literal(author)))
        else:
            log.warning("Could not parse edit date: %s", edit_date)
    # Collect results and return
    comment_uris = [comment_uri, edited_comment_uri]
    return comment_uris


def process_structure(
    structure, g, parent_uri=None, from_named_node=False, use_bnodes=False
):
    """
    This function parses fact structures, including complex facts such as AND/OR structures.

        Parameters:
            structure(dict): JSON representation of the node to be parsed
            g(rdflib.Graph()): The RDF graph to add the parse result to
            parent_uri(Node): the parent node to which any deeper-level structure should be appended
            from_named_node(bool): whether the function call was made from a named node.
                This determines whether an extra level of structure is needed for representing complex facts.
            use_bnodes(bool): if nodes with no existing identifier are needed,
                use blank nodes rather than UUID URIs.
        Returns:
            top_uri(Node): The top-level node in the parse result's structure. If no top_uri was
            created, defaults to parent_uri.
    """
    operator = structure.get("operatorToJoinChildren")
    children = structure.get("children", [])
    top_uri = None

    # ComplexFact
    # Process the function and recurse on the child nodes
    # NOTE we assume that any and only nodes with children are ComplexFact
    if children:
        if from_named_node and parent_uri:
            # Handle a call from the main function!
            # See comments above for details.
            g.remove((parent_uri, RDF.type, FLINT.Fact))
            unique_uri = parent_uri
            parent_uri = None
            from_named_node = False
        elif use_bnodes:
            unique_uri = BNode()
        else:
            unique_uri = id_to_iri(generate_unique_uri())
        g.add((unique_uri, RDF.type, FLINT.ComplexFact))
        # Add the function, if there is one
        # NOTE the editor might have "meaningless" parent-child levels without functions
        if operator:
            g.add((unique_uri, FLINT.hasFunction, URIRef(f"{FLINT}{operator}")))
        # Create a rdflib.collection.Collection to collect the operands
        operand_list = BNode()
        operands = Collection(g, operand_list, [])
        g.add((unique_uri, FLINT.hasOperands, operand_list))

        # if parent_uri:
        #     g.add((parent_uri, FLINT.hasOperand, unique_uri))

        for child in children:
            operand = process_structure(child, g, unique_uri, use_bnodes=use_bnodes)
            operands.append(operand)

        # If needed, remember this node,
        # so we can return the highest-level node later
        if not top_uri:
            top_uri = unique_uri

    # AtomicFact
    elif structure.get("frame"):
        top_uri = id_to_iri(structure["frame"])

    # Debug
    elif not from_named_node:
        # Named simple facts always have empty subdivision structure,
        # but otherwise, it seems we have struck on a needless empty node.
        log.warning(
            "Skipped exporting a frame that fits neither ComplexFact nor SimpleFact characteristics!"
        )
        log.warning("The frame's properties are: %s", structure)

    # Always return the top-level node
    if top_uri:
        return top_uri
    else:
        return parent_uri


def task_to_dataset(task: dict, use_bnodes=True) -> Dataset:
    """
    This function takes JSON data from the Norm Editor and transforms it to
    RDF that is compliant with the Flint ontology.

        Parameters:
            task(dict): the editor JSON (a Task, or a dict holding only "frames")
            use_bnodes(bool): if nodes with no existing identifier are needed,
                use blank nodes rather than UUID URIs.
    """
    # Initialize the dataset
    d = Dataset()

    # I specify the prefixes
    d.bind("calc", CALC)
    d.bind("co", CO)
    d.bind("editor", EDITOR)
    d.bind("flint", FLINT)
    d.bind("src", SRC)
    d.bind("choppr", CHOPPR)
    d.bind("oa", OA)

    # Initiate collections of sources and framesets
    sources = []
    framesets = []
    # Flint ontology metadata to annotate framesets with
    flint_onto_iri = URIRef("http://ontology.tno.nl/normengineering/flint")
    flint_version_iri = URIRef("http://ontology.tno.nl/normengineering/flint/1.0.0")

    # I iterate through the list of dictionaries and I look for the key "id" and build the uri.
    # for instance: 'id': 'd14a1648-f07c-48b8-ac0a-e07ccf2e95e2' becomes --> Editor:d14a1648-f07c-48b8-ac0a-e07ccf2e95e2

    # Parse sources into the output graph
    if "sourceDocs" in task:
        for source in task["sourceDocs"]:
            try:
                # Parse a source
                source_json = source["jsonLd"]
                source_json.pop(
                    "@id"
                )  # Drop the named graph identifier so rdflib does not choke on it
                expanded = jsonld.expand(
                    source_json, {"base": CHOPPR_BASE}
                )  # Expand using PyLD before parsing in RDFLib, as PyLD has better support for compacted JSON-LD
                source_graph = Graph()
                for json_graph in expanded:
                    source_graph.parse(data=json_graph, format="json-ld")
                # Include selected sentence IDs
                source_root = next(
                    source_graph.subjects(predicate=RDF.type, object=SRC.Source)
                )
                if source_root:
                    graph_iri = source_root
                    for selectedId in source["selectedSentencesIds"]:
                        source_graph.add(
                            (source_root, EDITOR.hasSelectedId, Literal(selectedId))
                        )
                    source_graph.add((source_root, RDF.type, CALC.Source))
                else:
                    graph_iri = BNode()
                    log.warning("No source root detected")
                named_graph = d.graph(identifier=graph_iri)
                named_graph += source_graph
                sources.append(source_root)  # Add to list to link to task

            except KeyError as e:
                log.warning(
                    "Did not detect JSON-LD source doc, skipping output (%s)", e
                )
    else:
        log.warning("Did not detect sources")

    # Initialize the named graph for the interpretation
    if "interpretation" in task:
        frameset = URIRef(task["interpretation"])
    else:
        frameset = BNode()
    g = d.graph(identifier=frameset)
    framesets.append(frameset)

    if "frames" in task:
        # Collect the frames as a FrameSet
        g.add((frameset, RDF.type, FLINT.FrameSet))
        g.add((frameset, CALC.usesOntology, flint_onto_iri))
        g.add((frameset, CALC.usesOntologyVersion, flint_version_iri))
        for item in task["frames"]:
            if "id" not in item or "typeId" not in item:
                log.warning(
                    "Skipping frame without 'id' or 'typeId' (id=%r, keys=%s)",
                    item.get("id"),
                    sorted(item),
                )
                continue
            id_value = item["id"]
            type_value = item["typeId"]
            uri = id_to_iri(id_value)
            g.add((frameset, CO.element, uri))

            # If the typeId is "other," then the uri is instantiated as a fact. If the typeid is claim_duty, the uri is instatiated
            # as a duty. Otherwise just as specified in the value of the typeId and capitalized

            frame_type = FRAME_TYPES.get(type_value)
            if frame_type is None:
                log.warning(
                    "Unknown typeId %r for frame %s, treating it as a Fact",
                    type_value,
                    id_value,
                )
                frame_type = FLINT.Fact
            g.add((uri, RDF.type, frame_type))

            if type_value == "fact":
                if (
                    "subTypeId" in item and item["subTypeId"] in FACT_SUBTYPES
                ):  # Look also in deprecated `subTypeId` for backwards compatibility with older versions
                    g.add((uri, RDF.type, FACT_SUBTYPES[item["subTypeId"]]))
                try:
                    # See if the fact has a known subtype
                    for subtype_id in item["subTypeIds"]:
                        if subtype_id in FACT_SUBTYPES:
                            fact_subtype = FACT_SUBTYPES[subtype_id]
                            # print(f"Found a subtype for ID {subtype_id}, denoting class {fact_subtype}!")
                            g.add((uri, RDF.type, fact_subtype))
                except KeyError:
                    pass

            elif type_value == "claim_duty":
                # Create OWL.sameAs relationship with dutyId
                if "dutyId" in item:
                    duty_id = item["dutyId"]
                    duty_uri = id_to_iri(duty_id)
                    g.add((uri, OWL.sameAs, duty_uri))
                    g.add((duty_uri, RDF.type, FLINT.Duty))

            # I take the value from the act and give it as a datatype through rdfs:comment

            if "act" in item:
                act_value = item["act"]
                act_literal = Literal(act_value, datatype=XSD.string)

                g.add((uri, RDFS.comment, act_literal))

            # I take the value from the claimduty and give it as a datatype through rdfs:comment

            if "claimduty" in item:
                claimduty_value = item["claimduty"]
                claimduty_literal = Literal(claimduty_value, datatype=XSD.string)

                g.add((uri, RDFS.comment, claimduty_literal))

            # I take the value from the fact and give it as a datatype through rdfs:comment

            if "fact" in item:
                fact_value = item["fact"]
                fact_literal = Literal(fact_value, datatype=XSD.string)

                g.add((uri, RDFS.comment, fact_literal))

            # The value of the label, I give as a rdfs:label
            if "label" in item:
                label_value = item["label"]
                label_literal = Literal(label_value, datatype=XSD.string)

                g.add((uri, RDFS.label, label_literal))

            # I check if the comment is not empty
            # if the comment is not an empty list
            # I take each string within the comment and create a triple with the each datatype value

            if "comments" in item and item["comments"]:
                for comment in item["comments"]:
                    comment_uris = process_comment(comment, g)
                    for comment_uri in comment_uris:
                        if comment_uri is not None:
                            g.add((comment_uri, OA.hasTarget, uri))

            # I save as datatype values the values within the annotations key.
            # I translate the key text and value into rdfs:label and literal
            # I translate the key character range  and value into editor:hasCharacterRange and literal
            # I translate the key position on screen and value into editor:hasPositionOnScreen and literal

            if "annotations" in item and item["annotations"]:
                for annotation in item["annotations"]:
                    # Process annotation position information
                    # used for display in the editor
                    if "positionOnScreen" in annotation:
                        position_on_screen = annotation["positionOnScreen"]
                        position_on_screen_literal = Literal(
                            str(position_on_screen), datatype=XSD.string
                        )
                        has_position_on_screen_uri = URIRef(
                            f"{EDITOR}hasPositionOnScreen"
                        )
                        g.add(
                            (
                                uri,
                                has_position_on_screen_uri,
                                position_on_screen_literal,
                            )
                        )

                    # Process source references and text fragments
                    source_graph = process_source(annotation, uri)
                    g += source_graph

            # I connect the duty to the uri of the uri of the holder and in case the uri has not been instatiated already as an agent,
            # I instatiate it as agent.

            if "holderId" in item:
                holder_Id = item["holderId"]
                holder_uri = id_to_iri(holder_Id)

                g.add((uri, FLINT.hasHolder, holder_uri))
                g.add((holder_uri, RDF.type, FLINT.Agent))

            # I connect the duty to the uri of the uri of the claimant and in case the uri has not been instatiated already as an agent,
            # I instatiate it as agent.

            if "claimantId" in item:
                claimant_Id = item["claimantId"]
                claimant_uri = id_to_iri(claimant_Id)

                g.add((uri, FLINT.hasClaimant, claimant_uri))
                g.add((claimant_uri, RDF.type, FLINT.Agent))

            # I connect the act to the uri of the action and in case the uri has not been instatiated already as an action,
            # I instatiate it as action. for instance -->
            # Editor:d14a1648-f07c-48b8-ac0a-e07ccf2e95e2 Flint:hasAction Editor:3a1a2a30-0dcb-4f8a-970d-b747c49b2db3.
            # Editor:3a1a2a30-0dcb-4f8a-970d-b747c49b2db3 a Flint:Action.

            if "actionId" in item:
                action_id = item["actionId"]
                action_uri = id_to_iri(action_id)

                g.add((uri, FLINT.hasAction, action_uri))
                g.add((action_uri, RDF.type, FLINT.Action))

            # I connect the act to the uri of the actor and in case the uri has not been instatiated already as an actor,
            # I instantiate it as actor. for instance -->
            # Editor:d14a1648-f07c-48b8-ac0a-e07ccf2e95e2 Flint:hasActor Editor:ec4ca93a-ef4e-437b-b700-6db3f89ce374.
            # Editor:ec4ca93a-ef4e-437b-b700-6db3f89ce374 a Flint:Actor.
            # However, if it is in the claim-duty frame the uri of the duty is connected to the agent through the hasClaimant
            # relationship (this is included to ensure backwards compatibility with old editor files in which claim-duty frames had an actorId instead of a claimantId)

            if "actorId" in item:
                actor_id = item["actorId"]
                actor_uri = id_to_iri(actor_id)

                if type_value == "claim_duty":
                    # Use FLINT.hasClaimant for claim-duty
                    g.add((uri, FLINT.hasClaimant, actor_uri))
                    g.add((actor_uri, RDF.type, FLINT.Agent))
                else:
                    # Default behavior hasActor
                    g.add((uri, FLINT.hasActor, actor_uri))
                    g.add((actor_uri, RDF.type, FLINT.Agent))

            # I connect the act to the uri of the object and in case the uri has not been instatiated already as an object,
            # I instatiate it as object. for instance -->
            # Editor:d14a1648-f07c-48b8-ac0a-e07ccf2e95e2 Flint:hasObject Editor:a3087da2-26f7-427c-a070-2e1ab678188e.
            # Editor:a3087da2-26f7-427c-a070-2e1ab678188e a Flint:Object.

            if "objectId" in item:
                object_id = item["objectId"]
                object_uri = id_to_iri(object_id)

                g.add((uri, FLINT.hasObject, object_uri))
                g.add((object_uri, RDF.type, FLINT.Object))

            # I connect the act to the uri of the recipient (Agent) and in case the uri has not been instatiated already as an Agent,
            # I instatiate it as Agent. for instance -->
            # Editor:d14a1648-f07c-48b8-ac0a-e07ccf2e95e2 Flint:hasRecipient Editor:8c11e7ef-ea64-4076-878d-2c67f20016dc .
            # Editor:8c11e7ef-ea64-4076-878d-2c67f20016dc a Flint:Agent.

            if "recipientId" in item:
                recipient_id = item["recipientId"]
                recipient_uri = id_to_iri(recipient_id)

                g.add((uri, FLINT.hasRecipient, recipient_uri))
                g.add((recipient_uri, RDF.type, FLINT.Agent))

            # I connect the act to the uri of the (simple) fact that the act creates. for instance -->
            # Editor:d14a1648-f07c-48b8-ac0a-e07ccf2e95e2 Flint:Creates Editor:62928c2c-49a9-4fa6-b067-b62d51298442.

            if "creates" in item:
                creates_list = item["creates"]

                for element in creates_list:
                    if "id" in element:
                        # Element is a dictionary with an id
                        element_id = element["id"]
                    else:
                        # Assume the element itself is the identifier string
                        element_id = element
                    creates_uri = id_to_iri(element_id)
                    g.add((uri, FLINT.creates, creates_uri))

            # I connect the act to the uri of the (simple) fact that the act terminates. for instance -->
            # Editor:d14a1648-f07c-48b8-ac0a-e07ccf2e95e2 Flint:Terminates Editor:35859462-d5b2-4cde-8393-11ea2aaaabcf.

            if "terminates" in item:
                terminates_list = item["terminates"]

                for element in terminates_list:
                    if "id" in element:
                        # Element is a dictionary with an id
                        element_id = element["id"]
                    else:
                        # Assume the element itself is the identifier string
                        element_id = element
                    terminates_uri = id_to_iri(element_id)
                    g.add((uri, FLINT.terminates, terminates_uri))

            # for complex structures

            item_uri = id_to_iri(item["id"]) if "id" in item else None

            # Process 'subdivision'
            if "subdivision" in item:
                process_structure(
                    item["subdivision"],
                    g,
                    parent_uri=item_uri,
                    from_named_node=True,
                    use_bnodes=use_bnodes,
                )

                # top_uri = process_structure(item['subdivision'], g)
                # if top_uri and item_uri:
                # g.add((top_uri, OWL.sameAs, item_uri))

            # Process 'precondition'
            if "precondition" in item:
                precondition = item["precondition"]

                # Check if the precondition contains a frame directly
                if "frame" in precondition:
                    frame_id = precondition["frame"]
                    frame_uri = id_to_iri(frame_id)
                    g.add((uri, FLINT.hasPrecondition, frame_uri))

                # If the precondition contains nested structure, process it
                else:
                    precondition_uri = process_structure(
                        item["precondition"], g, use_bnodes=use_bnodes
                    )
                    if precondition_uri and item_uri:
                        g.add((item_uri, FLINT.hasPrecondition, precondition_uri))

    # Prepare and parse Task RDF
    for frameset in framesets:
        g.add((frameset, RDF.type, CALC.Interpretation))
    # NOTE framesets were collected while parsing the data
    task_graph = Graph()
    process_task(task, task_graph, sources, framesets)
    try:
        task_id = task_graph.value(None, RDF.type, CALC.Task)
    except UniquenessError as e:
        log.warning("Multiple Tasks detected, picking an arbitrary one: %s", e)
        task_id = next(task_graph.subjects(predicate=RDF.type, object=CALC.Task))
    if task_id:
        named_graph = d.graph(identifier=task_id)
        named_graph += task_graph
    else:
        log.warning("No Task detected")
    return d


def task_to_trig(task: dict) -> str:
    """Convert editor JSON to Flint RDF, serialized as TriG."""
    return task_to_dataset(task).serialize(format="trig")


def process_source(annotation, uri):
    """Given an annotation JSON object, process source references and text fragments to RDF."""

    # Initialize graph
    g = Graph()

    # I specify the prefixes
    g.bind("editor", EDITOR)
    g.bind("flint", FLINT)
    g.bind("src", SRC)

    if "snippets" in annotation:
        for snippet in annotation["snippets"]:
            if "characterRange" in snippet or "text" in snippet:
                # There is a TextFragment being referenced
                text_fragment_iri = BNode()
                g.add((uri, FLINT.hasTextFragment, text_fragment_iri))
                g.add((text_fragment_iri, RDF.type, SRC.TextFragment))
                # Process the character range
                if snippet.get("characterRange"):
                    character_range = snippet["characterRange"]
                    character_range_iri = BNode()
                    g.add(
                        (text_fragment_iri, SRC.hasCharacterRange, character_range_iri)
                    )
                    g.add((character_range_iri, RDF.type, SRC.CharacterRange))
                    # Process the range indices
                    range_start = Literal(
                        min(character_range), datatype=XSD.nonNegativeInteger
                    )
                    range_end = Literal(
                        max(character_range), datatype=XSD.nonNegativeInteger
                    )
                    g.add((character_range_iri, SRC.startsAtIndex, range_start))
                    g.add((character_range_iri, SRC.endsAtIndex, range_end))
                # Add source element
                if "documentId" in snippet:
                    doc_iri = snippet["documentId"]
                    # Add IRI of the specific element, if available
                    if "sentenceIri" in snippet:
                        elem_iri_suffix = snippet["sentenceIri"]
                        element_iri = URIRef(f"{doc_iri.rstrip('/')}/{elem_iri_suffix}")
                        g.add((text_fragment_iri, SRC.isFragmentOf, element_iri))
                # Process source content (belongs to the fragment made above)
                if "text" in snippet:
                    text_value = snippet["text"]
                    # text_value = text_value.lstrip('\n').strip()
                    text_literal = Literal(text_value, datatype=XSD.string)
                    g.add((text_fragment_iri, SRC.hasContent, text_literal))
    return g


def process_task(json_data, g, sources=None, framesets=None):
    """Parse JSON data about the task.

    Tasks are defined in the Calculemus ontology. They include the motivation of the activities,
    as well as data such as sources and interpretations that are relevant to fulfilling the task."""
    # Handle absent variables
    if not sources:
        sources = []
    if not framesets:
        framesets = []
    # Parse the task info
    try:
        if json_data["type"] == "Task":
            task_uri = URIRef(json_data["id"])
            g.add((task_uri, RDF.type, CALC.Task))
            g.add((task_uri, RDFS.label, Literal(json_data["label"])))
            g.add((task_uri, RDFS.comment, Literal(json_data["description"])))
            if "hasEditor" in json_data:
                # Add a foaf:Agent with an rdfs:label property indicating the editor's name
                editor_uri = BNode()
                g.add((task_uri, CALC.hasEditor, editor_uri))
                g.add((editor_uri, RDF.type, URIRef("http://xmlns.com/foaf/0.1/Agent")))
                g.add((editor_uri, RDFS.label, Literal(json_data["hasEditor"])))
            # Set the edited timestamp to the current time
            g.add(
                (
                    task_uri,
                    CALC.hasEditedDate,
                    Literal(datetime.now(), datatype=XSD.dateTime),
                )
            )
            for involved_item in sources + framesets:
                g.add((task_uri, CALC.involves, involved_item))
        else:
            log.warning("No task detected")
    except KeyError as e:
        log.warning("Could not process task information: %s", e)
