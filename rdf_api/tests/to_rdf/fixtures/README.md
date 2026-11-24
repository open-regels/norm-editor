# JSON to RDF fixtures

- ActFrameComplexConj-Disj: An act with a precondition whose structure is as follows:
    ```
    AND [
        OR [
            Fact 1,
            Fact 2
        ],
        AND [
            Fact 3,
            Fact 4
        ]
    ]
    ```
- atomicNegatedFact: A complex fact with the following structure:
    ```
    AND [
        NOT [ Fact 1 ],
        Fact 1
    ]
    ```
    - Note the two atomic facts carry the same identity
- AtomicPrecondition: An Act whose precondition is one atomic fact.
- claim_duty: A Claim-Duty relation with a duty, holder, and claimant which are all atomic facts. 
- Conj_Disj: A complex fact with the following structure:
    ```
    OR [
        AND [
            Fact 1,
            Fact 2
        ],
        AND [
            Fact 3,
            Fact 4
        ]
    ]```
- doubleNegation:
    ```
    NOT [
        OR [
            AND [
                NOT [ Fact 1 ],
                Fact 2
            ],
            AND [
                Fact 3,
                Fact 4
            ]
        ]
    ]```
- factSubtypes: Five Fact frames with no source reference, four of which hold the four possible subtypes (Action, Agent, Duty, Object).
- negated_atomic_fact: An (atomic) fact which is the operand of a negated fact. `NOT [ Fact 1 ]`.
- Functions: Four basic Fact frames called Operand 1/2/3/4. Complex facts for the following functions: AND, OR, PLUS, MINUS, GreaterThan, GreaterEqualThan, LesserThan, LesserEqualThan, Equals, ASSIGN, IF.
    - The first four functions have Operands 1, 2, 3, respectively. The remaining functions have Operands 1, 2, 4.
    - The ASSIGN function only has Operands 1 and 2.
- negatedInnerFactFrame:
    ```
    AND [
        Fact 1,
        NOT [
            AND [
                Fact 2,
                Fact 3
            ]
        ]
    ]```
- NegatedOuterComplexFactFrame:
    ```
    NOT [
        OR [
            AND [
                Fact 1,
                Fact 2
            ],
            AND [
                Fact 3,
                Fact 4  
            ]
        ]
    ]```
- participatiewet (in `../../manual/`): Contains a source decomposition; the only Flint frame is a SimpleFact referencing a snippet from the source.
    - **NB** This test is provided for manual reference. The graphs are too large for tractable automated comparison through the test script.

- PrecDoubleNegationActFrame: An Act with a complex precondition, which is as follows:
    ```
    NOT [
        AND [
            AND [
                Fact 1,
                NOT [ Fact 2 ]
            ],
            Fact 3
        ]
    ]
    ```
- Task (in `../../manual/`): A simple Task with a source and a single Fact frame